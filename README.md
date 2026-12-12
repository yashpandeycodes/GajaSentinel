# GAJASENTINEL — AI Forest Intelligence Commander

GAJASENTINEL is an AI-powered Human–Elephant Conflict Intelligence and Dynamic Forest Response Coordination Network.  
This repository currently implements the isolated **AI Forest Intelligence Commander** module, providing event-driven advisory recommendations for forest officers.

> **Important Limitations (Development / Hackathon Stage):**
> - Operational data (`createMockOperationalDataAdapter`) uses **fictional in-memory mock records** and does **not** represent live incidents, real wildlife positions, or live patrol GPS.
> - Recommendation and officer-decision storage (`createMockRecommendationStoreAdapter`) is **in-memory only** and resets whenever the server process restarts.
> - **Authentication/authorization** and **persistent database storage** (e.g., PostgreSQL/PostGIS) are **required before production deployment**.
> - The AI Commander is strictly **advisory**: it never verifies incidents, assigns patrol teams, or publishes community alerts. Human forest officers retain final authority.

---

## Architecture

- **Provider-Independent Core (`lib/commander/`):**
  - **Schemas & Contracts:** Zod schemas and TypeScript discriminated unions for events, recommendations, response options, patrol proposals, alert drafts, and officer decisions (`lib/commander/schemas/`).
  - **Ports:** Read-only `OperationalDataPort` (`lib/commander/ports/operational-data.ts`) and `RecommendationStorePort` (`lib/commander/ports/recommendation-store.ts`).
  - **Controlled Tool Registry (`lib/commander/tools/`):** Input/output Zod-validated tools (11 total: 8 read-only operational queries, 1 deterministic `calculate_exposure` tool, and 2 draft-only proposal tools).
  - **Gemini Provider (`lib/commander/providers/gemini-provider.ts`):** Server-only adapter implementing `AIProvider` using `@google/genai`.
  - **Orchestrator (`lib/commander/orchestrator.ts`):** Event-driven evaluation with event filtering (`INCIDENT_REPORTED` and no-op updates are ignored) and a 5-round tool-call cap.
  - **Server Runtime (`lib/commander/runtime.ts` & `lib/commander/server.ts`):** Reusable server-only runtime wiring mock adapters and Gemini.

---

## Folder Structure

```text
app/
  api/
    commander/
      evaluate/route.ts          # POST: validate & evaluate Commander event
      recommendations/route.ts   # GET: fetch recommendations by ID or incidentId
lib/
  commander/
    index.ts                     # Client-safe public exports (types, schemas, registry, mock adapters)
    server.ts                    # Server-only exports (Gemini provider, config, runtime)
    config.ts                    # Server-only env validation (GEMINI_API_KEY, GEMINI_MODEL)
    runtime.ts                   # Shared server runtime factory
    orchestrator.ts              # Event filtering & tool-calling loop
    types.ts                     # Core domain record types
    prompts/system.ts            # Advisory system instructions
    providers/
      types.ts                   # Provider-independent AIProvider interface
      gemini-provider.ts         # @google/genai adapter
    ports/
      operational-data.ts        # Read-only operational query interfaces
      recommendation-store.ts    # Recommendation & officer decision store interface
    schemas/
      shared.ts                  # Shared priority, coordinate, ID, timestamp schemas
      events.ts                  # CommanderEvent discriminated union
      recommendations.ts         # CommanderRecommendation & OfficerDecision schemas
    tools/
      registry.ts                # Zod-validated ToolRegistry
      commander-tools.ts         # 11 controlled operational & draft tools
    adapters/mock/
      data.ts                    # Fictional Odisha-corridor mock records
      operational-data-adapter.ts
      recommendation-store-adapter.ts
scripts/
  verify-milestone-2.ts
  verify-milestone-3.ts
  verify-milestone-4.ts
```

---

## Installation & Environment Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and set your server-side Gemini key:
   ```bash
   cp .env.example .env.local
   ```
   ```env
   GEMINI_API_KEY=your-gemini-api-key
   GEMINI_MODEL=gemini-4-hydrogen
   ```
   Never prefix `GEMINI_API_KEY` with `NEXT_PUBLIC_`.

---

## Running the Development Server

```bash
npm run dev
```

The server starts at `http://localhost:3000`.

---

## API Endpoints

### `POST /api/commander/evaluate`

Validates a Commander event, filters non-actionable events (e.g., unverified `INCIDENT_REPORTED`), runs the AI Commander when actionable, and stores the `PENDING_REVIEW` recommendation.

**Example Event JSON (`SIGHTING_VERIFIED`):**
```json
{
  "eventId": "evt-101",
  "eventType": "SIGHTING_VERIFIED",
  "timestamp": "2026-12-12T06:32:00+05:30",
  "incidentId": "inc-001",
  "payload": {
    "sightingId": "sight-101",
    "verifiedByOfficerId": "off-dfo-01",
    "location": { "lat": 21.842, "lng": 86.318 },
    "herdSizeEstimate": 7
  }
}
```

**PowerShell:**
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/commander/evaluate" `
  -ContentType "application/json" `
  -Body '{"eventId":"evt-101","eventType":"SIGHTING_VERIFIED","timestamp":"2026-12-12T06:32:00+05:30","incidentId":"inc-001","payload":{"sightingId":"sight-101","verifiedByOfficerId":"off-dfo-01","location":{"lat":21.842,"lng":86.318},"herdSizeEstimate":7}}'
```

**curl:**
```bash
curl -X POST http://localhost:3000/api/commander/evaluate \
  -H "Content-Type: application/json" \
  -d '{"eventId":"evt-101","eventType":"SIGHTING_VERIFIED","timestamp":"2026-12-12T06:32:00+05:30","incidentId":"inc-001","payload":{"sightingId":"sight-101","verifiedByOfficerId":"off-dfo-01","location":{"lat":21.842,"lng":86.318},"herdSizeEstimate":7}}'
```

- `200 OK`: `status: "EVALUATED"` (with `recommendation`) or `status: "IGNORED"` (for `INCIDENT_REPORTED` / no-op events).
- `400 Bad Request`: Invalid JSON or schema validation error.
- `503 Service Unavailable`: `GEMINI_API_KEY` is not configured on the server.

### `GET /api/commander/recommendations`

Retrieve a recommendation by `recommendationId` or list recommendations by `incidentId`.

```bash
# By recommendationId
curl "http://localhost:3000/api/commander/recommendations?recommendationId=rec-001"

# By incidentId
curl "http://localhost:3000/api/commander/recommendations?incidentId=inc-001"
```

- `200 OK`: Recommendation object or list for the incident.
- `400 Bad Request`: Neither `recommendationId` nor `incidentId` supplied.
- `404 Not Found`: Requested `recommendationId` does not exist.

---

## Reusing the Commander in Server Code

```ts
import { createMockOperationalDataAdapter } from "@/lib/commander";
import { createGeminiCommander } from "@/lib/commander/server";

const commander = createGeminiCommander({
  operationalData: createMockOperationalDataAdapter(),
});

const result = await commander.handleEvent(eventPayload);
```
