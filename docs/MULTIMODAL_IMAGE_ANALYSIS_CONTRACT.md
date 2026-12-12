# Multimodal Elephant Sighting Image Analysis — API & Integration Contract

## 1. Endpoints

### `POST /api/v1/ai/sightings/image`
- **Auth:** Any authenticated session (`requireAuth()`).
- **Content-Type:** `multipart/form-data`
  - `file` *(required)*: Image binary (`image/jpeg`, `image/png`, `image/webp`; max `5 MB` / `AI_MAX_IMAGE_BYTES`). Validated via extension, declared MIME, magic bytes (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`), and structural integrity (`IHDR`/`IEND`, JPEG `FF D9`).
  - `reportId` *(optional)*: Existing `SightingReport.id`.
  - `divisionId` *(optional)*: Division for officer Socket.IO notification.
  - `reporterNotes` *(optional)*, `observedAt` *(optional ISO-8601)*.
  - `mode` *(optional)*: `"sync"` (default) or `"async"` (`202 Accepted` queued via `RedisAIJobQueue`).
  - Client-supplied local paths (`filePath`, `localPath`, `path`) are rejected (`400`).
- **Non-Blocking Behavior:** Report/upload never fails if Gemini is unavailable; the original image and hashes are preserved and `workflowStatus` transitions `UPLOADED → QUEUED → ANALYSING → FAILED` with `requiresHumanVerification: true`.

### `GET /api/v1/ai/sightings/image?evidenceId=<id>` (or `?reportId=<id>`)
- **Auth:** `OFFICER`/`ADMIN` or original `reporterUserId`.
- **Returns:** `SightingImageAnalysisRecord` inside standard `AIResponse<T>`.

## 2. Structured Analysis Output

```json
{
  "possibleElephantPresent": true,
  "visibleCountEstimate": {
    "approximate": 3,
    "min": 2,
    "max": 4,
    "multipleElephantsVisible": true,
    "note": "Partial occlusion behind vegetation."
  },
  "imageQuality": {
    "isBlurry": false,
    "isDark": false,
    "insufficientEvidence": false,
    "qualityRating": "CLEAR",
    "notes": ["Daylight visibility along crop boundary"]
  },
  "evidenceConfidence": {
    "level": "MEDIUM",
    "visualBasis": "Clear dorsal profile and trunk visible; partial occlusion on flank.",
    "calibrationNote": "Qualitative visual evidence confidence only; NOT a calibrated statistical probability or verified incident confidence.",
    "isCalibratedProbability": false
  },
  "observations": {
    "environmentalDetails": ["Paddy field border", "Wooded edge"],
    "elephantIndicators": ["Distinct trunk and ear outline"],
    "notes": []
  },
  "visibleHumanPresence": {
    "detected": false,
    "details": "No humans visibly present in frame."
  },
  "uncertaintyNotes": ["Third individual partially obscured by foliage"],
  "suggestedRiskLevel": "HIGH",
  "summary": "Three elephants possibly visible near paddy edge; officer review required.",
  "requiresHumanVerification": true,
  "advisoryOnly": true
}
```

## 3. Duplicate Screening & Persistence
- Computes **SHA-256** (`sha256`) for exact duplicates and a **64-bit SimHash** (`nearDuplicateHash`, Hamming distance `<= 8`) for near-duplicates, stored via `RedisEvidenceHashStore` (with in-memory fallback) and inside `AIAnalysis.observations.imageEvidence`.
- Proposed optional schema extension for Member 2 (`prisma/schema.prisma`): add `evidenceSha256 String?`, `nearDuplicateHash String?`, `storageObjectKey String?` on `AIAnalysis` or a dedicated `SightingEvidence` table so SQL queries can index exact hashes directly.

## 4. Socket.IO Event Integration
- `SocketBroadcasterAnalysisNotifier` (`lib/ai/evidence/analysis-notifier.ts`) publishes `notification:new` via the existing `RealtimeEventBroadcaster` (`src/socket/event-broadcaster.ts`) to `division:{divisionId}` and/or `user:{reporterUserId}` (never `:public` rooms). No second Socket.IO server is created.

