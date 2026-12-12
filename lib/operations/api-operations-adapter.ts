import type {
  AuthenticatedUser,
  Incident,
  IncidentPriority,
  LogIncidentDraft,
  OfficerVerificationStatus,
  OperationalStatus,
  RelatedSightingStatus,
} from "@/types";
import type {
  OperationsAdapter,
  OperationsServiceResult,
  OperationsWorkspaceSnapshot,
} from "./contracts";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ?? "";

function backendNotConfigured<T>(): OperationsServiceResult<T> {
  return {
    ok: false,
    error: {
      code: "BACKEND_NOT_CONFIGURED",
      message: API_BASE_URL
        ? "Officer incident endpoints are awaiting backend API contract alignment."
        : "Officer operations service is not connected yet. Connect the backend API to load and update live incidents.",
    },
  };
}

/**
 * Production-ready Officer Operations adapter scaffold.
 * Never falls back silently to demonstration data when real APIs are unavailable.
 */
export class ApiOperationsAdapter implements OperationsAdapter {
  public readonly mode = "backend" as const;

  public async loadWorkspace(): Promise<
    OperationsServiceResult<OperationsWorkspaceSnapshot>
  > {
    return backendNotConfigured();
  }

  public async getIncidentDetail(
    _incidentIdOrCode: string,
  ): Promise<OperationsServiceResult<Incident>> {
    void _incidentIdOrCode;
    return backendNotConfigured();
  }

  public async updateVerificationStatus(_params: {
    incidentId: string;
    verificationStatus: OfficerVerificationStatus;
    note?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    void _params;
    return backendNotConfigured();
  }

  public async updatePriority(_params: {
    incidentId: string;
    priority: IncidentPriority;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    void _params;
    return backendNotConfigured();
  }

  public async updateOperationalStatus(_params: {
    incidentId: string;
    operationalStatus: OperationalStatus;
    resolutionNote?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    void _params;
    return backendNotConfigured();
  }

  public async assignResponder(_params: {
    incidentId: string;
    responderId: string;
    instructions: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    void _params;
    return backendNotConfigured();
  }

  public async updateRelatedSighting(_params: {
    incidentId: string;
    relatedSightingId: string;
    status: Exclude<RelatedSightingStatus, "SUGGESTED">;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    void _params;
    return backendNotConfigured();
  }

  public async requestDemoAssessmentPreview(_params: {
    incidentId: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    void _params;
    return backendNotConfigured();
  }

  public async createOfficerIncident(_params: {
    draft: LogIncidentDraft;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    void _params;
    return backendNotConfigured();
  }
}
