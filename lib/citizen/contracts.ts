import type {
  AuthenticatedUser,
  SafetyAlert,
  SightingDraft,
  SightingReport,
  SubmissionResult,
} from "@/types";

export type CitizenServiceErrorCode =
  | "BACKEND_NOT_CONFIGURED"
  | "DEMO_DISABLED"
  | "UNAUTHENTICATED"
  | "VALIDATION_ERROR"
  | "NETWORK_ERROR";

export interface CitizenServiceError {
  code: CitizenServiceErrorCode;
  message: string;
}

export type CitizenServiceResult<TData> =
  | { ok: true; data: TData }
  | { ok: false; error: CitizenServiceError };

/**
 * Frontend Citizen Reporting & Safety Alert Adapter Contract.
 *
 * Integration requirements for Backend & AI teammates:
 * 1. Submission endpoint (e.g. multipart/form-data or signed Cloudinary upload + JSON POST):
 *    - Accepts `observedAtIso`, `elephantCount`, `location` (`localityName`, optional `gps`),
 *      `movementDirection`, `description`, optional image file, and optional audio blob.
 *    - Enforces authenticated citizen identity server-side (PostgreSQL ownership).
 * 2. Media storage (Cloudinary):
 *    - Backend issues signed upload parameters or receives multipart upload directly.
 *    - Never trust client-supplied verification statuses.
 * 3. Async AI / Officer Pipeline (Redis + BullMQ + Gemini):
 *    - Enqueues evidence analysis job asynchronously after report creation.
 *    - Returns initial `submissionStatus: "SUBMITTED"` and `verificationStatus: "PENDING_VERIFICATION"`.
 * 4. Report History (`GET` citizen's own reports):
 *    - Enforces row-level ownership (`reporterUserId === authenticatedUser.id`).
 *    - Maps backend status values centrally in `config/citizen-statuses.ts`.
 * 5. Safety Alerts (`GET` active & historical advisories + Socket.IO push):
 *    - Publishes general affected locality and safety guidance only;
 *      must redact exact wildlife coordinates and responder positions from citizen payloads.
 */
export interface CitizenReportingAdapter {
  readonly mode: "backend" | "demo";
  listMyReports(
    user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<readonly SightingReport[]>>;
  submitSighting(
    draft: SightingDraft,
    user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<SubmissionResult>>;
  listSafetyAlerts(): Promise<CitizenServiceResult<readonly SafetyAlert[]>>;
  confirmAlertReceived?(
    alertId: string,
  ): Promise<CitizenServiceResult<{ alertId: string; acknowledgedAtIso: string }>>;
}
