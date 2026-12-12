import type {
  AuthenticatedUser,
  CitizenSighting,
  Incident,
  IncidentEvent,
  IncidentPriority,
  LogIncidentDraft,
  OfficerVerificationStatus,
  OperationalStatus,
  RelatedSightingStatus,
  ResponderSummary,
} from "@/types";

export type OperationsErrorCode =
  | "BACKEND_NOT_CONFIGURED"
  | "DEMO_DISABLED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "VALIDATION_ERROR"
  | "DUPLICATE_ASSIGNMENT"
  | "NETWORK_ERROR";

export interface OperationsServiceError {
  code: OperationsErrorCode;
  message: string;
}

export type OperationsServiceResult<TData> =
  | { ok: true; data: TData }
  | { ok: false; error: OperationsServiceError };

export interface OperationsWorkspaceSnapshot {
  incidents: readonly Incident[];
  sightings: readonly CitizenSighting[];
  responders: readonly ResponderSummary[];
  events: readonly IncidentEvent[];
}

/**
 * Frontend Officer Operations & Incident Coordination Adapter Contract.
 *
 * Integration requirements for Backend & AI teammates:
 * 1. Officer Incidents & Reports (`GET` / `PATCH`):
 *    - Enforces OFFICER role authorisation on all endpoints.
 *    - Keeps citizen report IDs distinct from operational incident IDs (1..N linking).
 * 2. Gemini Multimodal Evidence Assessment (Redis + BullMQ + Gemini):
 *    - Populates `EvidenceAssessment` asynchronously without auto-verifying incidents.
 *    - Never invents confidence percentages if the model does not calibrate them.
 * 3. Related Sightings & Geospatial Settlement Exposure:
 *    - Supplies candidate associations and settlement exposure buffers with uncertainty metadata.
 *    - Officer explicitly confirms or dismisses suggested report associations.
 * 4. Responder Assignment & Incident Lifecycle:
 *    - Validates state transitions and active assignment uniqueness server-side.
 *    - Appends immutable audit events (`IncidentEvent`) for every decision.
 */
export interface OperationsAdapter {
  readonly mode: "backend" | "demo";

  loadWorkspace(): Promise<OperationsServiceResult<OperationsWorkspaceSnapshot>>;

  getIncidentDetail(
    incidentIdOrCode: string,
  ): Promise<OperationsServiceResult<Incident>>;

  updateVerificationStatus(params: {
    incidentId: string;
    verificationStatus: OfficerVerificationStatus;
    note?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>>;

  updatePriority(params: {
    incidentId: string;
    priority: IncidentPriority;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>>;

  updateOperationalStatus(params: {
    incidentId: string;
    operationalStatus: OperationalStatus;
    resolutionNote?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>>;

  assignResponder(params: {
    incidentId: string;
    responderId: string;
    instructions: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>>;

  updateRelatedSighting(params: {
    incidentId: string;
    relatedSightingId: string;
    status: Exclude<RelatedSightingStatus, "SUGGESTED">;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>>;

  requestDemoAssessmentPreview(params: {
    incidentId: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>>;

  createOfficerIncident(params: {
    draft: LogIncidentDraft;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>>;
}
