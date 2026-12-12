import type {
  AuthenticatedUser,
  SafetyAlert,
  SightingDraft,
  SightingReport,
  SubmissionResult,
} from "@/types";
import type {
  CitizenReportingAdapter,
  CitizenServiceResult,
} from "./contracts";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ?? "";

/**
 * Production-ready Citizen Reporting adapter scaffold.
 *
 * Never silently falls back to mock submission when real backend APIs are
 * unavailable or fail. Awaits Member 2's confirmed REST & Cloudinary endpoints.
 */
export class ApiCitizenAdapter implements CitizenReportingAdapter {
  public readonly mode = "backend" as const;

  public async listMyReports(
    _user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<readonly SightingReport[]>> {
    void _user;

    if (!API_BASE_URL) {
      return {
        ok: false,
        error: {
          code: "BACKEND_NOT_CONFIGURED",
          message:
            "Citizen reporting service is not connected yet. Reports will load once the backend API is configured.",
        },
      };
    }

    return {
      ok: false,
      error: {
        code: "BACKEND_NOT_CONFIGURED",
        message:
          "Citizen report history endpoint mapping is pending Member 2 contract confirmation.",
      },
    };
  }

  public async submitSighting(
    _draft: SightingDraft,
    _user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<SubmissionResult>> {
    void _draft;
    void _user;

    return {
      ok: false,
      error: {
        code: "BACKEND_NOT_CONFIGURED",
        message:
          "Sighting submission API is not connected yet. Real reports cannot be submitted until the backend contract is integrated.",
      },
    };
  }

  public async listSafetyAlerts(): Promise<
    CitizenServiceResult<readonly SafetyAlert[]>
  > {
    if (!API_BASE_URL) {
      return {
        ok: false,
        error: {
          code: "BACKEND_NOT_CONFIGURED",
          message:
            "Safety alerts service is not connected yet. Real alerts will appear once the backend API is configured.",
        },
      };
    }

    return {
      ok: false,
      error: {
        code: "BACKEND_NOT_CONFIGURED",
        message:
          "Safety alerts endpoint mapping is pending Member 2 contract confirmation.",
      },
    };
  }
}
