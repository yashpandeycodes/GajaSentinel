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
import type { AlertAckResponseType } from "@/types/citizen";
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

  private demoAlerts: SafetyAlert[] = DEMO_SAFETY_ALERTS.map((alert) => ({
    ...alert,
    odiaTitle:
      alert.odiaTitle ??
      (alert.severity === "HIGH"
        ? "ସନ୍ଧ୍ୟା ସମୟରେ ହାତୀ ଗତିବିଧି ସତର୍କତା (ନମୁନା)"
        : "ସାଧାରଣ ବନ୍ୟପ୍ରାଣୀ ସତର୍କତା (ନମୁନା)"),
    odiaMessage:
      alert.odiaMessage ??
      "ନମୁନା ସୂଚନା: ଜଙ୍ଗଲ ଧାର ରାସ୍ତାରୁ ନିରାପଦ ଦୂରତାରେ ରୁହନ୍ତୁ ଏବଂ ବନ ଅଧିକାରୀଙ୍କ ନିର୍ଦ୍ଦେଶ ପାଳନ କରନ୍ତୁ।",
  }));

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
    const locality = draft.location.localityName.trim() || "buffer road";

    return {
      ok: true,
      data: {
        report: newReport,
        isDemo: true,
        notice:
          "Demonstration submission recorded locally. No real forest officer has been notified.",
        ...(draft.evidence.audio
          ? {
              voiceDetectedLanguage: "Odia / English (Demo)",
              voiceTranscript: `${locality} ପାଖରେ ହାତୀ ଗତିବିଧି ଦେଖାଯାଇଛି। ଦୟାକରି ସତର୍କ ରୁହନ୍ତୁ।`,
              voiceTranslatedSummary: `Demo voice summary: Sighting reported near ${locality}. Stay at a safe distance while officer verification is pending.`,
              voiceOdiaSummary: `ଡେମୋ ସାରାଂଶ: ${locality} ଅଞ୍ଚଳରେ ହାତୀ ଦେଖାଯାଇଥିବା ସୂଚନା ମିଳିଛି। ଦୟାକରି ନିରାପଦ ଦୂରତାରେ ରୁହନ୍ତୁ।`,
            }
          : {}),
        ...(draft.evidence.image
          ? {
              imageAssessmentSummary:
                "Demo screening: Photo preserved in local session for advisory officer verification.",
            }
          : {}),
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

    return { ok: true, data: this.demoAlerts };
  }

  public async confirmAlertReceived(
    alertId: string,
    responseType: AlertAckResponseType = "RECEIVED",
  ): Promise<
    CitizenServiceResult<{
      alertId: string;
      acknowledgedAtIso: string;
      responseType?: AlertAckResponseType;
    }>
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

    const nowIso = new Date().toISOString();
    this.demoAlerts = this.demoAlerts.map((alert) =>
      alert.id === alertId
        ? {
            ...alert,
            acknowledgedByUser: true,
            acknowledgedAtIso: nowIso,
            ackResponseType: responseType,
            myResponseType: responseType,
          }
        : alert,
    );

    return {
      ok: true,
      data: {
        alertId,
        acknowledgedAtIso: nowIso,
        responseType,
      },
    };
  }
}
