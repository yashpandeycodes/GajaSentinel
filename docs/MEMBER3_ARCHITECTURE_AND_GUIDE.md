# GAJASENTINEL — Member 3 Architecture & Technical Guide

> **Subsystem Owner:** Member 3 (Real-Time Communication & Geospatial Intelligence)
> **Scope:** Dedicated Socket.IO Server, Redis Operational State, Live GPS Tracking, PostGIS Spatial Engine, Geofencing, Spatial-Temporal Clustering, Patrol Suitability & Dynamic Reassessment.

---

## 1. Overall Architecture

GAJASENTINEL coordinates four user roles across Odisha's human-elephant conflict divisions:
- **Citizens / Villagers** (`citizen`)
- **Field Responders / Patrol Teams** (`responder`)
- **Forest Officers** (`officer`)
- **Super Admin / Command Centre** (`admin`)

Member 3 runs as a **dedicated Node.js + TypeScript real-time & geospatial service** (`src/server.ts`) separate from Member 1's Next.js frontend and Member 2's main CRUD backend. Why separate?
1. Next.js serverless/App Router handlers are short-lived and cannot cleanly host long-lived stateful WebSocket connections or `@socket.io/redis-adapter` pub/sub listeners.
2. Isolation ensures zero merge conflicts with Member 1 (`app/`), Member 2 (main backend/auth/DB), and Member 4 (Gemini AI).

### System Flow Diagram

```text
  [Citizen / Officer / Responder Client]
                   │
      Socket.IO Handshake (Bearer / auth.token)
                   ▼
     [AuthVerifier (Member 2 Contract)]
                   │
     Verified Session (userId, role, divisionId, responderId?)
                   │
                   ▼
  [Socket.IO Server + Room Authorizer] ◄──► [Redis (@socket.io/redis-adapter)]
       │                    │
       │                    ├─► Presence / Last-Seen / Latest GPS Cache (TTL)
       │                    ├─► Event Deduplication (SET NX EX)
       │                    ├─► Rate Limiting (Atomic Lua INCR/PEXPIRE)
       │                    └─► Room Missed-Event Recovery Buffer
       ▼
  [GPS Tracking Engine] ──(throttled)──► [PersistencePort (PostgreSQL)]
       │                                      └─ responder_location_history
       ▼ (on movement threshold)
  [Geofence Engine + PostGIS] ──► [GeospatialRepositoryPort (SRID 4326 GEOGRAPHY)]
       │                              ├─ Nearby Villages / Responders
       │                              ├─ Circle & Polygon Geofences (GIST)
       │                              └─ Spatial-Temporal Clustering
       ▼
  [Patrol Suitability & Reassessment] ──► Emits `ai:plan:revised` (Advisory Only;
       ▲                                  Officer Approval Mandatory)
       │
  [RoutingProvider Abstraction (OSRM-ready / Explicitly Labeled Straight-Line)]
```

---

## 2. Beginner-Friendly Primer: How the Pieces Work Together

### Why Redis AND PostgreSQL?
- **Redis** is an in-memory key-value store designed for sub-millisecond reads/writes and automatic expiration (**TTLs**). We use Redis for **ephemeral operational state**: *"Who is online right now?"*, *"Where was Responder Alpha 5 seconds ago?"*, *"Did we already process this `eventId`?"*, and *"Did this responder send more than 10 GPS pings in 10 seconds?"*. Redis is **not** the permanent source of truth.
- **PostgreSQL + PostGIS** is our durable relational and geospatial database. Important history—GPS breadcrumbs, geofence transitions, road obstructions, and verified incidents—lives in PostgreSQL.
- **Graceful Degradation:** If Redis drops temporarily, `RedisManager` logs a warning, uses exponential backoff reconnection, reports `degraded: true` on `/ready`, and `RedisOperationalStore` falls back to `InMemoryOperationalStore` so the real-time server does not crash.

### Why PostGIS `GEOGRAPHY(Point, 4326)`?
- **WGS84 (`SRID 4326`)** is standard GPS latitude/longitude (`longitude` first in PostGIS `ST_MakePoint(lng, lat)`!).
- Using `GEOGRAPHY` instead of flat `GEOMETRY` makes `ST_Distance` and `ST_DWithin` automatically calculate real-world **meters** on Earth's curved surface—no manual UTM zone conversion needed across Odisha.
- **`GIST` indexes** make radius queries (`ST_DWithin`) fast even with thousands of villages and breadcrumbs.

---

## 3. Redis Key Conventions & TTL Policies

Defined in `src/redis/redis-keys.ts` (configurable prefix `REDIS_KEY_PREFIX`, default `gs`):

| Key Pattern | Purpose | Default TTL |
| :--- | :--- | :--- |
| `gs:presence:{responderId}` | JSON presence record (`isOnline`, `status`, `lastSeenAt`, `socketCount`) | `60s` (`GPS_PRESENCE_TTL_SECONDS`) |
| `gs:presence:sockets:{responderId}` | Redis Set of active socket IDs for multi-tab/reconnect accuracy | `60s` (refreshed) |
| `gs:presence:division:{divisionId}` | Set of `responderId`s currently tracked in a division | `max(600s, 2 * presenceTTL)` |
| `gs:gps:latest:{responderId}` | Latest `CachedResponderLocation` JSON | `300s` (`GPS_REDIS_TTL_SECONDS`) |
| `gs:gps:division:{divisionId}` | Set of `responderId`s with cached GPS in a division | `max(600s, 2 * gpsTTL)` |
| `gs:dedupe:{eventId}` | Atomic `SET ... NX EX` guard against duplicate event processing | `3600s` (`EVENT_DEDUPE_TTL_SECONDS`) |
| `gs:ratelimit:{scope}:{id}` | Atomic Lua fixed-window counter (`INCR` + `PEXPIRE`) | `windowMs` (e.g. `10s`) |
| `gs:geofence:state:{entityKey}:{fenceId}` | Stores `'1'`/`'0'` inside/outside state to prevent duplicate enter/exit alerts | `86400s` (24h) |
| `gs:recovery:{room}` | Capped list (`LTRIM`) of recent domain events for reconnect replay | `1800s` (`EVENT_RECOVERY_TTL_SECONDS`) |

---

## 4. GPS Tracking Workflow (`src/gps/gps-engine.ts`)

Every `responder:location:update` passes through a 10-step pipeline:
1. **Identity & Anti-Impersonation:** Verified from `socket.data.user`. Citizens are blocked; responders can only update their own `responderId`.
2. **Consent & Active-Duty Gate:** Requires `responder.trackingConsent === true` AND `responder.activeDuty === true`.
3. **Payload & Coordinate Validation:** Finite `latitude` in `[-90, 90]`, `longitude` in `[-180, 180]`, valid ISO `recordedAt`, rejects future clock skew (`> GPS_MAX_CLOCK_SKEW_SECONDS`), rejects stale samples (`> GPS_STALE_THRESHOLD_SECONDS`), rejects poor GPS accuracy (`> GPS_MAX_ACCURACY_METERS`).
4. **Rate Limiting:** Enforces `GPS_RATE_LIMIT_MAX_UPDATES` per `GPS_RATE_LIMIT_WINDOW_MS`.
5. **Deduplication & Out-of-Order Guard:** Claims `eventId` in Redis; compares `recordedAt` against cached `latest.recordedAt` and rejects older/equal timestamps (`STALE_OR_OUT_OF_ORDER`).
6. **Redis State Update:** Writes latest location + refreshes presence.
7. **Throttled PostgreSQL Persistence:** Persists breadcrumb to `responder_location_history` only if elapsed time `>= GPS_MIN_PERSIST_INTERVAL_MS` OR distance moved `>= GPS_MIN_PERSIST_DISTANCE_METERS` (or first fix / status change).
8. **Throttled Authorized Broadcast:** Emits `responder:location:broadcast` to `division:{divisionId}`, `responder:{responderId}`, and `incident:{incidentId}` (if assigned)—**never** to citizen `:public` rooms.
9. **Throttled Geofence Check:** Evaluates geofences when moved `>= GPS_MIN_GEOFENCE_CHECK_DISTANCE_METERS`.
10. **Stale GPS Sweep:** Periodic `runStaleSweepCycle` flags responders silent longer than `GPS_STALE_THRESHOLD_SECONDS`, alerts officers, and triggers reassessment.

---

## 5. PostGIS, Geofencing & Spatial-Temporal Clustering

- **PostGIS Setup:** See `sql/member3_postgis_requirements.sql` (and optional `sql/dev_seed_odisha.sql`). All queries in `src/adapters/postgres/postgis-geo.repository.ts` are strictly `$1..$N` parameterized.
- **Geofencing (`src/geo/geofence-engine.ts`):**
  - Supports **circular** (`center` + `radiusMeters`) and **polygon** (`GEOGRAPHY(Polygon, 4326)`) geofences, plus activation/deactivation.
  - Compares current inside/outside state with Redis `gs:geofence:state:{entityKey}:{fenceId}` so repeated pings inside a zone do **not** emit duplicate `enter` events.
  - Every `GeofenceTransitionPayload` sets `advisoryOnly: true`—geofence events are signals for officer review, never automatic emergency declarations.
- **Spatial Clustering (`src/geo/spatial-clustering.ts`):**
  - Groups nearby active reports within configurable `GEO_CLUSTER_RADIUS_METERS` (default `2000m`) and `GEO_CLUSTER_WINDOW_MINUTES` (default `120m`), excluding `false_alarm` and `rejected` reports.
  - Sets `status: 'corroborated'` **only** when verified incident count meets `minVerifiedForCorroboration` (default `1`); unverified sightings remain `'advisory'`.
- **Citizen Location Privacy (`src/geo/privacy-fuzzing.ts`):**
  - `fuzzGeoPoint` deterministically shifts sighting/incident coordinates within `GEO_PUBLIC_FUZZ_RADIUS_METERS` (default `750m`) for `:public` rooms and citizen snapshots so exact wildlife locations cannot be exploited.

---

## 6. Patrol Suitability Scoring & Dynamic Reassessment

- **Routing Abstraction (`src/adapters/routing/routing-provider.ts`):**
  - `StraightLineRoutingProvider` computes Haversine distance + estimated ETA at `ROUTING_ASSUMED_SPEED_KMH` and explicitly sets `isStraightLineApprox: true` and `label: 'Approximate straight-line distance (no external road routing API configured)'`.
  - `OsrmRoutingProvider` is ready for real OSRM road routing when `ROUTING_PROVIDER_MODE=osrm` and `ROUTING_BASE_URL` are configured (gracefully falling back with `isStraightLineApprox: true` if OSRM is unreachable).
- **Suitability Scoring (`src/patrol/suitability-engine.ts`):**
  - Disqualifies teams that are `offline`, `unavailable`, off-duty, out-of-division, at max workload (`activeAssignmentCount >= maxWorkload`), or have no known location.
  - Scores eligible candidates `0..100` using distance/ETA, workload headroom, capability match, status, and obstruction intersection (`obstructedByIds`), returning human-readable `reasons[]`.
- **Dynamic Reassessment (`src/patrol/reassessment-service.ts`):**
  - Triggered by reported road obstructions, assignment rejections, responder availability changes, stale GPS, or newly verified incidents.
  - Publishes `ai:plan:revised` with `requiresOfficerApproval: true`. **Officer approval remains mandatory; Member 3 never silently assigns teams.**

---

## 7. Environment Variables & Local Setup

Copy `.env.example` to `.env.local` (see `.env.example` for full defaults and descriptions).

### Start Infrastructure (Redis + PostGIS)
```bash
docker compose up -d
```

### Start Member 3 Real-Time Server
```bash
# With PostgreSQL + Redis (from Docker Compose):
npm run realtime:dev

# Or without external DB using in-memory persistence adapter for quick local testing:
# (PowerShell)
$env:USE_IN_MEMORY_PERSISTENCE="true"; npm run realtime:dev
```

### Health & Readiness Endpoints
- `GET http://localhost:4000/health` — liveness probe (`200 OK`)
- `GET http://localhost:4000/ready` — checks PostgreSQL/PostGIS and Redis (`200` when ready or Redis-degraded, `503` if PostgreSQL is down)

### Running Checks & Tests
```bash
npm run typecheck
npm run lint
npm test
```

---

## 8. Known Limitations & Future Improvements

1. **Docker Daemon Not Running During Build:** Live PostgreSQL/PostGIS and Redis containers were not booted in this environment because Docker Desktop's engine daemon was stopped; PostGIS SQL queries were verified via parameterized SQL inspection and mock `PgClientManager` tests, and Redis outage fallback was tested directly. Run `docker compose up -d` and execute `sql/member3_postgis_requirements.sql` + `sql/dev_seed_odisha.sql` when testing against live containers.
2. **Road Routing Provider:** Defaults to `StraightLineRoutingProvider` (clearly flagged `isStraightLineApprox: true`) until an OSRM/Mapbox key or self-hosted Odisha road graph is connected.
3. **Recovery Buffer Scope:** Missed-event recovery buffers (`EVENT_RECOVERY_BUFFER_SIZE=200`, `EVENT_RECOVERY_TTL_SECONDS=1800`) are tuned for transient disconnects; long-term history queries should use Member 2's REST APIs.
4. **Stale Sweep Division Discovery:** Standalone server tracks divisions dynamically from active traffic unless `staleSweepDivisionIds` is supplied from Member 2's division repository.
