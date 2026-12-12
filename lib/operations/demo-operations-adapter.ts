import { IS_DEMO_AUTH_ENABLED } from "@/config/auth";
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
import {
  assignDemoResponder,
  createDemoOfficerIncident,
  findDemoIncident,
  getDemoOperationsSnapshot,
  requestDemoAssessment,
  updateDemoOperationalStatus,
  updateDemoPriority,
  updateDemoRelatedSighting,
  updateDemoVerification,
} from "./demo-operations-store";

function demoDisabled<T>(): OperationsServiceResult<T> {
  return {
    ok: false,
    error: {
      code: "DEMO_DISABLED",
      message: "Demonstration operations mode is disabled in this environment.",
    },
  };
}

/**
 * Development-only Officer Operations Adapter backed by the shared in-memory store.
 * Completely inert when IS_DEMO_AUTH_ENABLED is false.
 */
export class DemoOperationsAdapter implements OperationsAdapter {
  public readonly mode = "demo" as const;

  public async loadWorkspace(): Promise<
    OperationsServiceResult<OperationsWorkspaceSnapshot>
  > {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    return { ok: true, data: getDemoOperationsSnapshot() };
  }

  public async getIncidentDetail(
    incidentIdOrCode: string,
  ): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    const found = findDemoIncident(incidentIdOrCode);
    if (!found) {
      return {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: `Incident "${incidentIdOrCode}" could not be found in this demonstration workspace.`,
        },
      };
    }
    return { ok: true, data: found };
  }

  public async updateVerificationStatus(params: {
    incidentId: string;
    verificationStatus: OfficerVerificationStatus;
    note?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    const res = updateDemoVerification(params);
    if (!res.ok) {
      return {
        ok: false,
        error: { code: "VALIDATION_ERROR", message: res.error },
      };
    }
    return { ok: true, data: res.data };
  }

  public async updatePriority(params: {
    incidentId: string;
    priority: IncidentPriority;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    const res = updateDemoPriority(params);
    if (!res.ok) {
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: res.error },
      };
    }
    return { ok: true, data: res.data };
  }

  public async updateOperationalStatus(params: {
    incidentId: string;
    operationalStatus: OperationalStatus;
    resolutionNote?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    const res = updateDemoOperationalStatus(params);
    if (!res.ok) {
      return {
        ok: false,
        error: { code: "INVALID_TRANSITION", message: res.error },
      };
    }
    return { ok: true, data: res.data };
  }

  public async assignResponder(params: {
    incidentId: string;
    responderId: string;
    instructions: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    const res = assignDemoResponder(params);
    if (!res.ok) {
      return {
        ok: false,
        error: { code: "DUPLICATE_ASSIGNMENT", message: res.error },
      };
    }
    return { ok: true, data: res.data };
  }

  public async updateRelatedSighting(params: {
    incidentId: string;
    relatedSightingId: string;
    status: Exclude<RelatedSightingStatus, "SUGGESTED">;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    const res = updateDemoRelatedSighting(params);
    if (!res.ok) {
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: res.error },
      };
    }
    return { ok: true, data: res.data };
  }

  public async requestDemoAssessmentPreview(params: {
    incidentId: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    const res = requestDemoAssessment(params);
    if (!res.ok) {
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: res.error },
      };
    }
    return { ok: true, data: res.data };
  }

  public async createOfficerIncident(params: {
    draft: LogIncidentDraft;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (!IS_DEMO_AUTH_ENABLED) return demoDisabled();
    await new Promise((resolve) => setTimeout(resolve, 250));
    return { ok: true, data: createDemoOfficerIncident(params) };
  }
}
