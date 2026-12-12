# GAJASENTINEL — Member 4 GenAI & Intelligence Architecture

> **Subsystem Owner:** Member 4 (GenAI & Intelligence Engineering)  
> **Scope:** Google Gemini SDK Integration, 11-Service Intelligence Layer, Shared `AIResponse` Contract, Redis Background Processing, Health Checks, and Human-in-the-Loop Operational Safeguards.

---

## 1. Architecture Overview

All Member 4 AI modules live server-side under `lib/ai/` (with existing Commander orchestrator & tools under `lib/commander/`) and are exposed to authorized Officers/Admins via `app/api/v1/ai/`.

```text
  [Next.js API Routes (/api/v1/ai/*)]  ──► requireAuth(["OFFICER", "ADMIN"])
                   │
                   ├──► Synchronous Execution ──► [11 AI Services (lib/ai/services/*)]
                   │                                     │
                   └──► Async Queue (/api/v1/ai/jobs)    ▼
                             │                  [GeminiClientService (@google/genai)]
                             ▼                    ├─ Timeouts (AbortSignal + httpOptions)
                    [RedisAIJobQueue]             ├─ Bounded Retries (429 / 5xx / timeout)
                    (ioredis + memory fallback)   ├─ Structured JSON + Zod Validation
                             │                    └─ Multimodal & Function Calling
                             ▼
                    [AIJobWorker] ──► [AIAuditService + AIAnalysisStorePort / RecommendationStorePort]
```

---

## 2. The 11 AI Services

| # | Service | File | Responsibility |
| :--- | :--- | :--- | :--- |
| 1 | `GeminiClientService` | `lib/ai/services/gemini-client.service.ts` | Official `@google/genai` wrapper: multimodal, structured JSON, function calling, timeouts, bounded retries, error classification, health check |
| 2 | `ImageIntelligenceService` | `lib/ai/services/image-intelligence.service.ts` | Multimodal elephant image triage (`elephantDetected`, count, herd composition, risk signals, `requiresHumanVerification: true`) |
| 3 | `VoiceIntelligenceService` | `lib/ai/services/voice-intelligence.service.ts` | Multilingual (Odia/Hindi/English) voice note transcription & sighting clue extraction |
| 4 | `StructuredExtractionService` | `lib/ai/services/structured-extraction.service.ts` | Normalizes unstructured field reports into structured entities, conflict type, and missing fields |
| 5 | `DuplicateDetectionService` | `lib/ai/services/duplicate-detection.service.ts` | Deterministic Haversine + time-window pre-filter followed by Gemini semantic duplicate scoring |
| 6 | `IncidentCorrelationService` | `lib/ai/services/incident-correlation.service.ts` | Correlates incoming reports with active incidents & Member 3 spatial clusters |
| 7 | `IncidentSummarizationService` | `lib/ai/services/incident-summarization.service.ts` | Produces executive summaries strictly separating `verifiedFacts` from `unverifiedClaims` |
| 8 | `AICommanderService` | `lib/ai/services/ai-commander.service.ts` | Evaluates verified domain events via `lib/commander` tools; outputs `PENDING_REVIEW` recommendations |
| 9 | `AIPlanningService` | `lib/ai/services/ai-planning.service.ts` | Generates multi-option tactical response plans & alert drafts using Member 3 spatial/patrol context |
| 10 | `SituationBriefingService` | `lib/ai/services/situation-briefing.service.ts` | Division-wide shift briefings, hotspot summaries, and officer decision backlog |
| 11 | `AIAuditService` | `lib/ai/services/ai-audit.service.ts` | Records lifecycle, model, latency, and sanitized error metadata for every AI invocation |

---

## 3. Shared AI Response Envelope

Every AI service and `/api/v1/ai/*` endpoint returns:

```ts
interface AIResponse<T> {
  success: boolean;
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "REQUIRES_REVIEW";
  data: T | null;
  error: {
    code: AIErrorCode;
    message: string;
    retryable: boolean;
    statusCode?: number;
    details?: unknown;
  } | null;
  model: string;
  processingTime: number; // ms
  requestId: string;
}
```

---

## 4. Operational Safety & Authority Boundaries

1. **Server-Side Isolation:** `assertServerSide()` throws immediately if any AI config/client module is loaded in a browser runtime. `GEMINI_API_KEY` is never prefixed with `NEXT_PUBLIC_` and is stripped by `redactSecrets()` before logging or returning errors.
2. **Pre-Persistence Validation:** Every structured Gemini response is parsed and validated with Zod before returning or calling `AIAnalysisStorePort` / `RecommendationStorePort`. Malformed responses fail with `MALFORMED_RESPONSE`.
3. **No Direct Operational Mutations:** AI services never mutate `SightingReport`, `Incident`, `Assignment`, `ResponderProfile`, or `Notification` tables.
4. **Mandatory Human Approval:** Patrol assignment proposals, community alert drafts, and Commander recommendations enforce `requiresOfficerApproval: true`, `requiresHumanVerification: true`, and `reviewStatus: "PENDING_REVIEW"`.
5. **Authorized Execution Only:** All `/api/v1/ai/*` endpoints enforce `requireAuth(["OFFICER", "ADMIN"])`.

---

## 5. Environment Variable Reference

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for live Gemini) | — | Google Gemini API key (server-side only; never expose to frontend) |
| `GEMINI_MODEL` | No | `gemini-4-hydrogen` | Primary Gemini model identifier |
| `GEMINI_MULTIMODAL_MODEL` | No | `GEMINI_MODEL` | Optional model override for image & voice multimodal analysis |
| `GEMINI_PLANNING_MODEL` | No | `GEMINI_MODEL` | Optional model override for Commander, Planning & Situation Briefing |
| `GEMINI_FAST_MODEL` | No | `GEMINI_MODEL` | Optional model override for structured extraction & duplicate detection |
| `GEMINI_TIMEOUT_MS` | No | `25000` | Per-attempt request timeout in milliseconds (`500..180000`) |
| `GEMINI_HEALTH_TIMEOUT_MS` | No | `5000` | Health-check timeout in milliseconds (`500..30000`) |
| `GEMINI_MAX_RETRIES` | No | `2` | Bounded retry attempts for retryable errors (`429`, `5xx`, timeout) |
| `GEMINI_RETRY_BASE_DELAY_MS` | No | `400` | Initial exponential backoff delay in milliseconds |
| `GEMINI_RETRY_MAX_DELAY_MS` | No | `5000` | Maximum backoff delay cap in milliseconds |
| `AI_QUEUE_CONCURRENCY` | No | `3` | Target concurrency for background AI job processing |
| `AI_JOB_MAX_ATTEMPTS` | No | `3` | Maximum queue attempts before moving a failed job to dead-letter |
| `AI_JOB_TTL_SECONDS` | No | `86400` | Redis TTL for stored AI job state and deduplication keys |

---

## 6. Redis Background Processing

Reuses the existing `RedisManager` (`ioredis`) infrastructure with graceful degradation to `InMemoryAIJobQueue` when Redis is offline:

- `{REDIS_KEY_PREFIX}:ai:queue:pending` — FIFO Redis list of queued `jobId`s
- `{REDIS_KEY_PREFIX}:ai:queue:deadletter` — List of permanently failed `jobId`s after `maxAttempts`
- `{REDIS_KEY_PREFIX}:ai:job:{jobId}` — JSON job state (`QUEUED` → `PROCESSING` → `COMPLETED` | `REQUIRES_REVIEW` | `FAILED`) with `EX` TTL
- `{REDIS_KEY_PREFIX}:ai:dedupe:{dedupeKey}` — Optional idempotency key preventing duplicate job enqueueing

API endpoints:
- `GET /api/v1/ai/health` — Non-secret Gemini connectivity & model availability check (`OFFICER` / `ADMIN`)
- `POST /api/v1/ai/analyze` — Synchronous execution of any AI intelligence operation (`OFFICER` / `ADMIN`)
- `POST /api/v1/ai/jobs` — Enqueue background AI job (`202 Accepted` with `jobId`) (`OFFICER` / `ADMIN`)
- `GET /api/v1/ai/jobs` — Inspect queue backend & pending/dead-letter counts (`OFFICER` / `ADMIN`)
- `GET /api/v1/ai/jobs/:jobId` — Poll background job status & validated result (`OFFICER` / `ADMIN`)

---

## 7. Integration Contract Proposals (Missing Cross-Member Links)

Because unrelated modules (`app/api/v1/reports`, `prisma/schema.prisma`, `src/socket`) were left untouched per team boundaries, the following interface proposals are ready for cross-member sign-off:

### Proposal A: Sighting Report Submission → Async AI Triage Hook (Member 2 ↔ Member 4)
When `POST /api/v1/reports` persists a `SightingReport`:
1. Call `getAIRuntime().jobQueue.enqueue(...)` with `dedupeKey: "report:${report.id}:triage"` for:
   - `IMAGE_INTELLIGENCE` (if `imageUrl` is present)
   - `VOICE_INTELLIGENCE` (if `audioUrl` is present)
   - `STRUCTURED_EXTRACTION` (always on `description`)
2. Run `AIJobWorker` in a background worker process (e.g., `tsx` worker or hooked into `src/server.ts`) configured with `PrismaAIAnalysisAdapter` so validated results write to `AIAnalysis` (`status: REQUIRES_REVIEW`, `requiresHumanVerification: true`).

### Proposal B: Durable AI Audit & Recommendation Tables (Member 2 Schema Extension)
`prisma/schema.prisma` currently has `AIAnalysis` (tied to `SightingReport`), while `AIAuditRecord` and `CommanderRecommendation` use `AIAuditStorePort` / `RecommendationStorePort` (in-memory by default). Proposed Prisma models for durable storage:
- `AIAuditLog`: `(id, requestId, operation, status, model, processingTimeMs, success, errorCode, actorUserId, reportId?, incidentId?, divisionId?, outputSummary, createdAt)`
- `AIRecommendation`: `(id, incidentId, triggeredByEventId, reviewStatus, priority, payloadJson, supersededById?, createdAt)` + `OfficerRecommendationDecision`

### Proposal C: Real-Time Advisory Broadcast (Member 3 ↔ Member 4)
When `AIJobWorker` completes a `REQUIRES_REVIEW` analysis or `AICommanderService` produces a `PENDING_REVIEW` recommendation, emit to `division:{divisionId}` (officer/admin room ONLY — never `:public` citizen rooms):
- Event: `ai:analysis:ready` with `{ requestId, operation, reportId?, incidentId?, status: "REQUIRES_REVIEW", requiresOfficerApproval: true }`.

