# GAJASENTINEL — Integration Handoff Contracts (Members 1, 2 & 4)

All shared TypeScript contracts live in `src/contracts/` and are re-exported from `src/index.ts`.

---

## 1. Member 1 (Frontend / Next.js)

### Connecting to Socket.IO
Point the client to `NEXT_PUBLIC_REALTIME_URL` (local: `http://localhost:4000`):
```ts
import { io } from 'socket.io-client';

const socket = io(process.env.NEXT_PUBLIC_REALTIME_URL!, {
  auth: { token: sessionAccessToken },
  transports: ['websocket', 'polling'],
});
```

### Handling Reconnection & Missed Events
```ts
let lastSeenEventTimestamp = new Date().toISOString();

socket.on('connect', () => {
  socket.emit(
    'events:recover',
    {
      room: userRole === 'citizen' ? `division:${divisionId}:public` : `division:${divisionId}`,
      sinceTimestamp: lastSeenEventTimestamp,
    },
    (ack) => {
      if (ack.ok && ack.data?.events) {
        // Replay missed events in UI state
      }
    },
  );
});
```

### Map Snapshot REST Endpoint
- `GET /api/v1/geo/snapshot?divisionId=<id>` with `Authorization: Bearer <token>`
- Citizens automatically receive fuzzed incident coordinates and an empty `responders: []` array.
- Officers/admins/responders receive division incidents, active geofences, active obstructions, and responder locations.

---

## 2. Member 2 (Main Backend, Auth & PostgreSQL Schema)

### A. Authentication Contract (`src/contracts/auth.contract.ts`)
Member 3 supports two production-ready verification modes via `.env`:
1. **Shared HS256 JWT (`AUTH_PROVIDER_MODE=hmac`):** Sign JWTs with `AUTH_JWT_SECRET` (>= 32 chars) containing claims:
   ```json
   {
     "userId": "usr_123",
     "role": "officer",
     "divisionId": "div-similipal",
     "responderId": "resp-alpha-1",
     "exp": 1797000000
   }
   ```
2. **HTTP Verification Endpoint (`AUTH_PROVIDER_MODE=http`):** Set `AUTH_VERIFY_URL=http://localhost:3000/api/auth/verify`. Member 3 sends `POST` with `{ token }` and expects `{ userId, role, divisionId, responderId? }`.

### B. Database Schema Requirements (`sql/member3_postgis_requirements.sql`)
Please review and merge `sql/member3_postgis_requirements.sql` into your canonical migrations:
- Requires `CREATE EXTENSION IF NOT EXISTS postgis;`
- Uses `GEOGRAPHY(Point, 4326)` and `GEOGRAPHY(Polygon, 4326)` with `GIST` indexes.
- Core tables used by Member 3: `divisions`, `villages`, `responders`, `incidents`, `incident_clusters`, `responder_location_history`, `geofences`, `geofence_events`, `road_obstructions`, `realtime_domain_events`.

### C. Broadcasting Domain Events from Member 2 APIs
When Member 2 verifies an incident, creates an officer-approved assignment, or publishes a community alert, call `runtime.socketServer.broadcaster`:
- `broadcaster.broadcastSightingOrIncident('incident:verified', payload)` (auto-fuzzes for citizen `:public` rooms)
- `broadcaster.broadcastAssignment('assignment:created', payload)`
- `broadcaster.broadcastAlertPublished(payload)`

---

## 3. Member 4 (Gemini AI & AI Commander)

Import `AiCommanderSpatialContract` (`src/contracts/ai.contract.ts`) or call Member 3's HTTP endpoints with an officer/admin token:

| Method (`AiSpatialService`) | HTTP Endpoint | Purpose |
| :--- | :--- | :--- |
| `getAvailableResponders(divisionId)` | `GET /api/v1/patrol/responders/available?divisionId=...` | Returns active-duty available teams enriched with live Redis GPS/presence |
| `getNearbyVillages({ point, radiusMeters, divisionId })` | — *(in-process service)* | PostGIS `ST_DWithin` villages ordered by meter distance |
| `getNearbyTeams({ point, radiusMeters, divisionId })` | — *(in-process service)* | PostGIS `ST_DWithin` responders ordered by distance |
| `getIncidentSpatialContext(incidentId)` | `GET /api/v1/ai/incidents/:id/context` | Returns incident + nearby villages + nearby teams + active obstructions + spatial cluster |
| `recommendPatrolCandidates({ incidentId, requiredCapabilities })` | `GET /api/v1/ai/incidents/:id/candidates` | Deterministic ranked candidates with scores, ETA, `isStraightLineApprox` flag, and human-readable reasons |

> **Authority Boundary:** `recommendPatrolCandidates` and `ai:plan:revised` are strictly advisory (`requiresOfficerApproval: true`). Member 2's backend + Forest Officer approval must execute actual assignment creation.
