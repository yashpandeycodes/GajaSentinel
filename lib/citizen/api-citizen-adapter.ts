import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  AuthenticatedUser,
  HerdCountOption,
  ReportStatus,
  SafetyAlert,
  SightingDraft,
  SightingReport,
  SubmissionResult,
  VerificationStatus,
} from "@/types";
import type { AlertAckResponseType } from "@/types/citizen";
import type {
  CitizenReportingAdapter,
  CitizenServiceResult,
} from "./contracts";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ?? "";

interface BackendReportRow {
  id: string;
  reporterId: string;
  incidentId?: string | null;
  description: string;
  latitude: number;
  longitude: number;
  village?: string | null;
  district?: string | null;
  elephantCount?: number | null;
  imageUrl?: string | null;
  videoUrl?: string | null;
  audioUrl?: string | null;
  status: string;
  observedAt: string;
  createdAt: string;
}

interface BackendReportsListResponse {
  success?: boolean;
  message?: string;
  reports?: BackendReportRow[];
}

interface BackendCreateReportResponse {
  success?: boolean;
  message?: string;
  report?: BackendReportRow;
}

interface BackendAlertsResponse {
  success?: boolean;
  message?: string;
  alerts?: SafetyAlert[];
}

function buildApiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

function mapHerdCountToInt(option: HerdCountOption): number | undefined {
  switch (option) {
    case "1":
      return 1;
    case "2_TO_3":
      return 2;
    case "4_TO_6":
      return 4;
    case "7_PLUS":
      return 7;
    case "UNKNOWN":
    default:
      return undefined;
  }
}

function mapIntToHerdCount(count?: number | null): HerdCountOption {
  if (!count || count < 1) return "UNKNOWN";
  if (count === 1) return "1";
  if (count <= 3) return "2_TO_3";
  if (count <= 6) return "4_TO_6";
  return "7_PLUS";
}

function mapBackendReportStatus(rawStatus: string): {
  reportStatus: ReportStatus;
  verificationStatus: VerificationStatus;
} {
  switch (rawStatus) {
    case "VERIFIED":
      return { reportStatus: "VERIFIED", verificationStatus: "VERIFIED" };
    case "PROCESSING":
    case "PENDING_VERIFICATION":
      return {
        reportStatus: "UNDER_REVIEW",
        verificationStatus: "UNDER_REVIEW",
      };
    case "REJECTED":
    case "DUPLICATE":
      return {
        reportStatus: "UNABLE_TO_VERIFY",
        verificationStatus: "UNABLE_TO_VERIFY",
      };
    case "SUBMITTED":
    default:
      return {
        reportStatus: "SUBMITTED",
        verificationStatus: "PENDING_VERIFICATION",
      };
  }
}

function mapBackendReport(row: BackendReportRow): SightingReport {
  const mappedStatuses = mapBackendReportStatus(row.status);
  return {
    id: row.id,
    reporterUserId: row.reporterId,
    observedAtIso: row.observedAt,
    submittedAtIso: row.createdAt,
    elephantCount: mapIntToHerdCount(row.elephantCount),
    localityName: row.village?.trim() || row.district?.trim() || "Reported area",
    districtOrBlock: row.district ?? undefined,
    hasGpsCoordinates:
      Number.isFinite(row.latitude) && Number.isFinite(row.longitude),
    movementDirection: "UNKNOWN",
    description: row.description,
    hasPhotoEvidence: Boolean(row.imageUrl),
    hasVideoEvidence: Boolean(row.videoUrl),
    hasVoiceEvidence: Boolean(row.audioUrl),
    submissionStatus: "SUBMITTED",
    verificationStatus: mappedStatuses.verificationStatus,
    reportStatus: mappedStatuses.reportStatus,
    isDemo: false,
  };
}

function buildReportDescription(draft: SightingDraft): string {
  const trimmed = draft.description.trim();
  if (trimmed.length >= 10) {
    return trimmed;
  }
  const locality = draft.location.localityName.trim();
  const base = `Elephant sighting reported near ${locality} (movement: ${draft.movementDirection}, herd: ${draft.elephantCount}).`;
  return trimmed ? `${trimmed} — ${base}` : base;
}

function toPastOrCurrentIso(rawDate: string): string {
  const parsed = Date.parse(rawDate);
  const nowMs = Date.now();
  if (Number.isNaN(parsed)) {
    return new Date(nowMs - 1000).toISOString();
  }
  return new Date(Math.min(parsed, nowMs - 1000)).toISOString();
}

/**
 * Production Citizen Reporting & Safety Alert adapter wired to Member 2's
 * `/api/v1/reports` and `/api/v1/alerts` endpoints.
 */
export class ApiCitizenAdapter implements CitizenReportingAdapter {
  public readonly mode = "backend" as const;

  public async listMyReports(
    _user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<readonly SightingReport[]>> {
    void _user;
    try {
      const response = await fetch(buildApiUrl(API_ENDPOINTS.reports.list), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (response.status === 401) {
        return {
          ok: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "Sign in to view your sighting reports.",
          },
        };
      }

      const payload = (await response
        .json()
        .catch(() => null)) as BackendReportsListResponse | null;

      if (!response.ok || !payload?.success || !Array.isArray(payload.reports)) {
        return {
          ok: false,
          error: {
            code: "NETWORK_ERROR",
            message: payload?.message ?? "Failed to load your sighting reports.",
          },
        };
      }

      return {
        ok: true,
        data: payload.reports.map(mapBackendReport),
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message: "Unable to reach the sighting report service.",
        },
      };
    }
  }

  public async submitSighting(
    draft: SightingDraft,
    _user: AuthenticatedUser,
  ): Promise<CitizenServiceResult<SubmissionResult>> {
    void _user;

    if (!draft.location.gps) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            "GPS coordinates are required by the backend. Please click 'Use current location' in Step 2 before submitting.",
        },
      };
    }

    try {
      const elephantCount = mapHerdCountToInt(draft.elephantCount);
      const response = await fetch(buildApiUrl(API_ENDPOINTS.reports.create), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          description: buildReportDescription(draft),
          latitude: draft.location.gps.latitude,
          longitude: draft.location.gps.longitude,
          village: draft.location.localityName.trim(),
          ...(draft.location.districtOrBlock?.trim()
            ? { district: draft.location.districtOrBlock.trim() }
            : {}),
          ...(elephantCount !== undefined ? { elephantCount } : {}),
          observedAt: toPastOrCurrentIso(draft.observedAtIso),
        }),
      });

      if (response.status === 401) {
        return {
          ok: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "Your session expired. Sign in again to submit this report.",
          },
        };
      }

      const payload = (await response
        .json()
        .catch(() => null)) as BackendCreateReportResponse | null;

      if (!response.ok || !payload?.success || !payload.report) {
        return {
          ok: false,
          error: {
            code: response.status === 400 ? "VALIDATION_ERROR" : "NETWORK_ERROR",
            message:
              payload?.message ??
              "Failed to submit sighting report. Please check your details and try again.",
          },
        };
      }

      const mediaNotes: string[] = [];
      let imageAssessmentSummary: string | undefined;
      let voiceTranscript: string | undefined;
      let voiceTranslatedSummary: string | undefined;
      let voiceOdiaSummary: string | undefined;
      let voiceDetectedLanguage: string | undefined;

      if (draft.evidence.image) {
        try {
          const imageForm = new FormData();
          imageForm.append("file", draft.evidence.image.file);
          imageForm.append("reportId", payload.report.id);
          imageForm.append("mode", "sync");
          if (draft.description.trim()) {
            imageForm.append("reporterNotes", draft.description.trim());
          }
          imageForm.append("observedAt", toPastOrCurrentIso(draft.observedAtIso));

          const imgRes = await fetch(buildApiUrl(API_ENDPOINTS.ai.sightingImage), {
            method: "POST",
            credentials: "include",
            body: imageForm,
          });
          if (imgRes.ok) {
            const imgJson = (await imgRes.json().catch(() => null)) as {
              data?: {
                analysis?: {
                  summary?: string | null;
                } | null;
              } | null;
            } | null;
            const summary = imgJson?.data?.analysis?.summary?.trim();
            if (summary) {
              imageAssessmentSummary = summary;
            }
          }
          mediaNotes.push(
            imgRes.ok
              ? "Image analyzed by AI evidence screening"
              : "Image attached (AI screening unavailable)",
          );
        } catch {
          mediaNotes.push("Image upload skipped due to network interruption");
        }
      }

      if (draft.evidence.video) {
        try {
          const videoForm = new FormData();
          videoForm.append("file", draft.evidence.video.file);
          videoForm.append("reportId", payload.report.id);

          const vidRes = await fetch(buildApiUrl(API_ENDPOINTS.ai.sightingVideo), {
            method: "POST",
            credentials: "include",
            body: videoForm,
          });
          mediaNotes.push(
            vidRes.ok
              ? "Video clip uploaded for officer review"
              : "Video clip upload skipped (check size/format)",
          );
        } catch {
          mediaNotes.push("Video upload skipped due to network interruption");
        }
      }

      if (draft.evidence.audio) {
        try {
          const audioForm = new FormData();
          const mimeLower = draft.evidence.audio.mimeType.toLowerCase();
          const audioExt = mimeLower.includes("mpeg") || mimeLower.includes("mp3")
            ? "mp3"
            : mimeLower.includes("wav")
              ? "wav"
              : mimeLower.includes("ogg")
                ? "ogg"
                : mimeLower.includes("mp4") || mimeLower.includes("m4a")
                  ? "m4a"
                  : mimeLower.includes("aac")
                    ? "aac"
                    : "webm";
          const uploadName =
            draft.evidence.audio.fileName?.trim() || `voice-note.${audioExt}`;
          audioForm.append(
            "file",
            draft.evidence.audio.blob,
            uploadName,
          );
          audioForm.append("reportId", payload.report.id);
          audioForm.append("mode", "sync");
          audioForm.append(
            "locationContext",
            draft.location.localityName.trim(),
          );

          const voiceRes = await fetch(buildApiUrl(API_ENDPOINTS.ai.sightingVoice), {
            method: "POST",
            credentials: "include",
            body: audioForm,
          });
          if (voiceRes.ok) {
            const voiceJson = (await voiceRes.json().catch(() => null)) as {
              data?: {
                analysis?: {
                  originalTranscript?: string | null;
                  translatedTranscript?: string | null;
                  englishOperationalSummary?: string | null;
                  odiaCitizenSummary?: string | null;
                  detectedLanguage?: string | null;
                } | null;
              } | null;
            } | null;
            const analysis = voiceJson?.data?.analysis;
            if (analysis) {
              if (analysis.originalTranscript?.trim()) {
                voiceTranscript = analysis.originalTranscript.trim();
              }
              const translated =
                analysis.translatedTranscript?.trim() ||
                analysis.englishOperationalSummary?.trim();
              if (translated) {
                voiceTranslatedSummary = translated;
              }
              if (analysis.odiaCitizenSummary?.trim()) {
                voiceOdiaSummary = analysis.odiaCitizenSummary.trim();
              }
              if (analysis.detectedLanguage?.trim()) {
                voiceDetectedLanguage = analysis.detectedLanguage.trim();
              }
            }
          }
          mediaNotes.push(
            voiceRes.ok
              ? "Voice note transcribed for officer triage"
              : "Voice note attached (AI transcription unavailable)",
          );
        } catch {
          mediaNotes.push("Voice upload skipped due to network interruption");
        }
      }

      return {
        ok: true,
        data: {
          report: mapBackendReport(payload.report),
          isDemo: false,
          notice:
            mediaNotes.length > 0
              ? `Sighting saved to database. ${mediaNotes.join("; ")}.`
              : "Sighting saved to database and queued for Forest Officer verification.",
          ...(voiceTranscript ? { voiceTranscript } : {}),
          ...(voiceTranslatedSummary ? { voiceTranslatedSummary } : {}),
          ...(voiceOdiaSummary ? { voiceOdiaSummary } : {}),
          ...(voiceDetectedLanguage ? { voiceDetectedLanguage } : {}),
          ...(imageAssessmentSummary ? { imageAssessmentSummary } : {}),
        },
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message: "Unable to reach the sighting submission service.",
        },
      };
    }
  }

  public async listSafetyAlerts(): Promise<
    CitizenServiceResult<readonly SafetyAlert[]>
  > {
    try {
      const response = await fetch(buildApiUrl(API_ENDPOINTS.alerts.list), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (response.status === 401) {
        return {
          ok: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "Sign in to view community safety alerts.",
          },
        };
      }

      const payload = (await response
        .json()
        .catch(() => null)) as BackendAlertsResponse | null;

      if (!response.ok || !payload?.success || !Array.isArray(payload.alerts)) {
        return {
          ok: false,
          error: {
            code: "NETWORK_ERROR",
            message: payload?.message ?? "Failed to load safety alerts.",
          },
        };
      }

      return {
        ok: true,
        data: payload.alerts,
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message: "Unable to reach the safety alerts service.",
        },
      };
    }
  }

  public async confirmAlertReceived(
    alertId: string,
    responseType: AlertAckResponseType = "RECEIVED",
    note?: string,
  ): Promise<
    CitizenServiceResult<{
      alertId: string;
      acknowledgedAtIso: string;
      responseType?: AlertAckResponseType;
    }>
  > {
    try {
      const response = await fetch(
        buildApiUrl(API_ENDPOINTS.alerts.acknowledge),
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            alertId,
            responseType,
            ...(note?.trim() ? { note: note.trim() } : {}),
          }),
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
        alertId?: string;
        acknowledgedAtIso?: string;
        responseType?: AlertAckResponseType;
      } | null;

      if (!response.ok || !payload?.success) {
        return {
          ok: false,
          error: {
            code: response.status === 401 ? "UNAUTHENTICATED" : "NETWORK_ERROR",
            message: payload?.message ?? "Failed to confirm alert receipt.",
          },
        };
      }

      return {
        ok: true,
        data: {
          alertId: payload.alertId ?? alertId,
          acknowledgedAtIso:
            payload.acknowledgedAtIso ?? new Date().toISOString(),
          responseType: payload.responseType ?? responseType,
        },
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message: "Unable to reach alert confirmation service.",
        },
      };
    }
  }
}
