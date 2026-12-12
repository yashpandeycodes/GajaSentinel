# AI Forest Intelligence Commander — Integration Guide

## 1. Architecture
`ForestCommanderService` (`lib/ai/services/forest-commander.service.ts`) is an event-driven, tool-using operational agent backed by:
- **Deterministic Backend Scoring**: `AiCommanderSpatialContract.recommendPatrolCandidates()` (with deterministic Haversine/status fallback from `OperationalDataPort`). Gemini never invents distances, ETAs, or team availability.
- **Controlled Gemini Function Calling**: `ControlledToolExecutorService` + `ControlledToolRegistry` (12 read-only tools with role auth, division isolation, timeouts, and tool audit trail).
- **Separate Officer Decision Store**: `ForestCommanderStorePort` stores AI plans, separate `CommanderPlanOfficerDecision` records (`APPROVED` | `REJECTED` | `MODIFIED`), and `CommanderAuditLogRecord` (`incidentId`, `triggerEventId`, `modelName`, `promptVersion`, `approvalStatus`, `latestOfficerDecisionId`).
- **Real-Time Socket.IO Events**: Publishes `ai:plan:generated` and `ai:plan:revised` (`AiPlanEventPayload`) via `RealtimeEventBroadcaster.broadcastAiPlan()`.

## 2. Endpoints (`requireAuth(["OFFICER", "ADMIN"])`)
| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/v1/ai/commander?divisionId=...&incidentId=...` | `GET` | Current situation, active recommendations, plan history, audit logs |
| `/api/v1/ai/commander` | `POST` | Generate or regenerate recommendation (`incidentId`, `divisionId`, `eventId?`, `triggerReason`) |
| `/api/v1/ai/commander/[planId]` | `GET` | Plan details, incident plan history, separate officer decisions |
| `/api/v1/ai/commander/[planId]/decision` | `POST` | `APPROVED`, `REJECTED`, or `MODIFIED` (team selection & edited alert draft) |

## 3. Safety Guarantees
- `requiresOfficerApproval: true` enforced on every plan and `communityAlertDraft`.
- Unsafe citizen instructions (approaching/confronting elephants, firecrackers) are blocked (`SAFETY_BLOCKED`).
- Fabricated team IDs not present in deterministic backend candidates are rejected (`MALFORMED_RESPONSE`).
- No patrol dispatch or alert broadcast executes automatically upon AI plan generation.

