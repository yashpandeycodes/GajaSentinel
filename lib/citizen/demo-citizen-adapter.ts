import { IS_DEMO_AUTH_ENABLED } from "@/config/auth";
import { DEMO_SAFETY_ALERTS } from "@/data/mock/citizen-data";
import {
  getDemoCitizenReportsForUser,
  submitDemoCitizenSighting,
} from "@/lib/operations/demo-operations-store";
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

/**
 * Development-only Citizen reporting adapter backed by the shared in-memory
 * demo operations store so submitted sightings enter the officer verification queue.
 * Sensitive GPS coordinates, photographs, and audio recordings are NEVER persisted
 * to localStorage or sessionStorage.
 */
export class DemoCitizenAdapter implements CitizenReportingAdapter {
  public readonly mode = "demo" as const;

  public async listMyReports(
    user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<readonly SightingReport[]>> {
    if (!IS_DEMO_AUTH_ENABLED) {
      return {
        ok: false,
        error: {
          code: "DEMO_DISABLED",
          message: "Demo reporting is disabled in this environment.",
        },
      };
    }

    return {
      ok: true,
      data: getDemoCitizenReportsForUser(user.id),
    };
  }

  public async submitSighting(
    draft: SightingDraft,
    user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<SubmissionResult>> {
    if (!IS_DEMO_AUTH_ENABLED) {
      return {
        ok: false,
        error: {
          code: "DEMO_DISABLED",
          message: "Demo reporting is disabled in this environment.",
        },
      };
    }

    // Brief realistic async delay for duplicate-submit protection testing
    await new Promise((resolve) => setTimeout(resolve, 350));

    const newReport = submitDemoCitizenSighting(draft, user);

    return {
      ok: true,
      data: {
        report: newReport,
        isDemo: true,
        notice:
          "Demonstration submission recorded locally. No real forest officer has been notified.",
      },
    };
  }

  public async listSafetyAlerts(): Promise<
    CitizenServiceResult<readonly SafetyAlert[]>
  > {
    if (!IS_DEMO_AUTH_ENABLED) {
      return {
        ok: false,
        error: {
          code: "DEMO_DISABLED",
          message: "Demo alerts are disabled in this environment.",
        },
      };
    }

    return { ok: true, data: DEMO_SAFETY_ALERTS };
  }
}
