import { IS_DEMO_AUTH_ENABLED } from "@/config/auth";
import { DEMO_CITIZEN_REPORTS, DEMO_SAFETY_ALERTS } from "@/data/mock/citizen-data";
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
 * In-memory demo report store for the active browser session only.
 * Sensitive GPS coordinates, photographs, and voice recordings are intentionally
 * NOT persisted to localStorage or sessionStorage.
 */
let demoReportsStore: SightingReport[] = [...DEMO_CITIZEN_REPORTS];
let demoSequence = 1042;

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

    // Demo ownership check: each demo citizen sees only their own demo reports
    const scopedReports = demoReportsStore
      .filter((report) => report.reporterUserId === user.id)
      .sort(
        (a, b) => Date.parse(b.submittedAtIso) - Date.parse(a.submittedAtIso),
      );

    return { ok: true, data: scopedReports };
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
    await new Promise((resolve) => setTimeout(resolve, 450));

    demoSequence += 1;
    const reportId = `DEMO-RPT-${demoSequence}`;
    const newReport: SightingReport = {
      id: reportId,
      reporterUserId: user.id,
      observedAtIso: draft.observedAtIso,
      submittedAtIso: new Date().toISOString(),
      elephantCount: draft.elephantCount,
      localityName: draft.location.localityName.trim(),
      districtOrBlock: draft.location.districtOrBlock?.trim() || undefined,
      hasGpsCoordinates: Boolean(draft.location.gps),
      gpsAccuracyMeters: draft.location.gps?.accuracyMeters,
      movementDirection: draft.movementDirection,
      description: draft.description.trim() || undefined,
      hasPhotoEvidence: Boolean(draft.evidence.image),
      hasVoiceEvidence: Boolean(draft.evidence.audio),
      voiceDurationSeconds: draft.evidence.audio?.durationSeconds,
      submissionStatus: "DEMO_SUBMITTED",
      verificationStatus: "PENDING_VERIFICATION",
      reportStatus: "SUBMITTED",
      isDemo: true,
    };

    demoReportsStore = [newReport, ...demoReportsStore];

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
