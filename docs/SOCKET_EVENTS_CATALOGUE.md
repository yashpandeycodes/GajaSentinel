# GAJASENTINEL — Socket.IO Event Catalogue & Room Contract

## 1. Connection Lifecycle

1. **Handshake Authentication:**
   Client connects to `REALTIME_PORT` (default `4000`) with a verified token from Member 2:
   ```ts
   const socket = io('http://localhost:4000', {
     auth: { token: '<JWT_OR_SESSION_TOKEN>' },
     transports: ['websocket', 'polling'],
   });
   ```
   *(Also accepts `Authorization: Bearer <token>` header.)*
2. **Server Verification:** `io.use(...)` calls `AuthVerifier.verifyToken(token)`. Invalid/missing/expired tokens are rejected immediately before `'connection'` fires.
3. **Default Room Assignment (Server-Side Only):**
   - All users: `user:{userId}`
   - `officer | responder | admin`: `division:{divisionId}`
   - `responder` (with `responderId`): `responder:{responderId}`
   - `citizen`: `division:{divisionId}:public` *(never private `division:{id}` or `responder:{id}`)*
4. **Presence:** If `user.responderId` is present (and not `citizen`), Redis presence increments `socketCount` and sets `isOnline: true`. On `disconnect`, `socketCount` decrements and transitions to offline when `0`.
5. **Reconnection & Missed-Event Recovery:**
   After reconnecting, clients call `events:recover` with `{ room, lastEventId?, sinceTimestamp?, limit? }`. Server verifies authorization via `canRecoverRoom` before returning buffered events.

---

## 2. Room Authorization Matrix

| Room Pattern | `citizen` | `responder` | `officer` | `admin` |
| :--- | :--- | :--- | :--- | :--- |
| `user:{userId}` | Own only | Own only | Own only | Any |
| `division:{divisionId}` | **DENIED** | Own division | Own division | Any |
| `division:{divisionId}:public` | Own division | Own division | Own division | Any |
| `incident:{incidentId}` | Redirected to `:public` (same division) | Same division | Same division | Any |
| `responder:{responderId}` | **DENIED** | Own only | Same division | Any |

---

## 3. Standard Envelope & Acknowledgement (`AckResponse`)

Every client-to-server domain event includes:
```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440000",
  "timestamp": "2026-12-12T08:00:00.000Z",
  "correlationId": "optional-trace-id"
}
```
Server acknowledgements return:
```ts
// Success
{ ok: true, eventId: string, serverTimestamp: string, deduplicated?: boolean, data?: T }

// Failure
{
  ok: false,
  eventId?: string,
  serverTimestamp: string,
  errorCode: 'VALIDATION_ERROR' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'RATE_LIMITED' | 'STALE_OR_OUT_OF_ORDER' | 'TRACKING_NOT_PERMITTED' | 'INACCURATE_GPS' | 'INTERNAL_ERROR',
  message: string,
  retryable?: boolean
}
```

---

## 4. Client -> Server Events

| Event Name | Allowed Roles | Key Payload Fields (`src/contracts/events.contract.ts`) | Behaviour |
| :--- | :--- | :--- | :--- |
| `responder:location:update` | `responder`, `admin` | `responderId?`, `latitude`, `longitude`, `accuracyMeters`, `recordedAt`, `assignmentId?`, `trackingStatus` (`active\|paused\|arriving`), `speedMps?`, `headingDeg?` | Anti-impersonation, consent/duty check, rate-limit, dedupe, Redis update, throttled PG persist, authorized broadcast, geofence check |
| `responder:status:update` | `responder`, `admin` | `responderId?`, `status` (`available\|dispatched\|on_scene\|unavailable\|offline`), `activeDuty?`, `trackingConsent?`, `reason?` | Updates status + presence, emits `responder:status:changed`, triggers patrol reassessment |
| `assignment:accepted` | `responder`, `admin` | `assignmentId`, `incidentId`, `estimatedArrivalMinutes?` | Broadcasts `assignment:updated` (`status: 'accepted'`) |
| `assignment:rejected` | `responder`, `admin` | `assignmentId`, `incidentId`, `reason` | Broadcasts `assignment:updated` (`status: 'rejected'`) & triggers patrol reassessment |
| `responder:arrived` | `responder`, `admin` | `assignmentId`, `incidentId`, `latitude`, `longitude`, `accuracyMeters` | Broadcasts `assignment:updated` (`status: 'arrived'`) |
| `route:obstruction:reported` | `responder`, `officer`, `admin` | `incidentId?`, `assignmentId?`, `latitude`, `longitude`, `radiusMeters`, `severity`, `description` | Persists obstruction, broadcasts `route:obstruction:broadcast`, triggers patrol reassessment |
| `room:subscribe` | Authenticated | `roomKind` (`division\|incident\|responder\|user`), `targetId` | Server-authorized room join |
| `room:unsubscribe` | Authenticated | `roomKind`, `targetId` | Leaves resolved room |
| `events:recover` | Authenticated | `room`, `sinceTimestamp?`, `lastEventId?`, `limit?` | Replays missed buffered events if authorized |

---

## 5. Server -> Client Events

| Event Name | Target Rooms | Payload Summary |
| :--- | :--- | :--- |
| `sighting:created` | `division:{id}`, `incident:{id}` (exact) + `:public` (fuzzed) | `eventId`, `timestamp`, `sightingId`, `incidentId?`, `divisionId`, `location` (`isApproximate`), `verificationStatus`, `summary` |
| `incident:created` | `division:{id}`, `incident:{id}` + `:public` (fuzzed) | `eventId`, `timestamp`, `incidentId`, `divisionId`, `status`, `verificationStatus`, `severity`, `location`, `nearbyVillageNames?`, `clusterId?` |
| `incident:updated` | `division:{id}`, `incident:{id}` + `:public` (fuzzed) | Same as `incident:created` |
| `incident:verified` | `division:{id}`, `incident:{id}` + `:public` (fuzzed) | Same as `incident:created` |
| `incident:cluster:updated` | `division:{id}` | `clusterId`, `status` (`advisory\|corroborated\|resolved`), `centroid`, `radiusMeters`, `incidentCount`, `verifiedCount`, `incidentIds`, `advisoryNote` |
| `responder:location:broadcast` | `division:{id}`, `responder:{id}`, `incident:{id}` *(NEVER `:public`)* | `responderId`, `divisionId`, `assignmentId?`, `latitude`, `longitude`, `accuracyMeters`, `speedMps?`, `headingDeg?`, `recordedAt`, `trackingStatus`, `isStale` |
| `responder:status:changed` | `division:{id}`, `responder:{id}` | `responderId`, `divisionId`, `previousStatus?`, `status`, `isOnline`, `lastSeenAt`, `reason?` |
| `assignment:created` | `division:{id}`, `incident:{id}`, `responder:{id}` | `assignmentId`, `incidentId`, `responderId`, `divisionId`, `status`, `approvedByOfficerId?`, `reason?` |
| `assignment:updated` | `division:{id}`, `incident:{id}`, `responder:{id}` | Same as `assignment:created` |
| `ai:plan:generated` | `division:{id}`, `incident:{id}` | `planId`, `incidentId`, `divisionId`, `requiresOfficerApproval: true`, `triggerReason`, `recommendedCandidates[]` |
| `ai:plan:revised` | `division:{id}`, `incident:{id}` | Same as `ai:plan:generated` |
| `alert:published` | `division:{id}`, `division:{id}:public` | `alertId`, `divisionId`, `incidentId?`, `severity`, `title`, `message`, `targetVillageIds`, `approvedByOfficerId` |
| `notification:new` | `user:{id}` or `division:{id}` | `notificationId`, `category`, `severity`, `title`, `body`, `metadata?` |
| `geofence:transition` | `division:{id}`, `responder:{id}` (or `incident:{id}`) | `geofenceId`, `geofenceName`, `zoneType`, `entityType`, `entityId`, `transition` (`enter\|exit`), `latitude`, `longitude`, `advisoryOnly: true` |
| `route:obstruction:broadcast` | `division:{id}`, `incident:{id}` | `obstructionId`, `divisionId`, `incidentId?`, `assignmentId?`, `reportedByResponderId?`, `latitude`, `longitude`, `radiusMeters`, `severity`, `description` |
