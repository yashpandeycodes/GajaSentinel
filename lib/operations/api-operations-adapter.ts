import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  AuthenticatedUser,
  CitizenSighting,
  EvidenceAssessment,
  HerdCountOption,
  Incident,
  IncidentEvent,
  IncidentPriority,
  LogIncidentDraft,
  OfficerVerificationStatus,
  OperationalStatus,
  RelatedSightingStatus,
  ResponderAssignment,
  ResponderAvailabilityStatus,
  ResponderSummary,
  VerificationStatus,
} from "@/types";
import type {
  OperationsAdapter,
  OperationsErrorCode,
  OperationsServiceError,
  OperationsServiceResult,
  OperationsWorkspaceSnapshot,
} from "./contracts";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ?? "";

const REPORT_PREFIX = "report:";

interface BackendUserRef {
  id: string;
  name: string;
  role: string;
}

interface BackendAnalysisRow {
  id: string;
  modelName?: string | null;
  status: string;
  elephantDetected?: boolean | null;
  elephantCount?: number | null;
  confidence?: number | null;
  riskLevel?: string | null;
  summary?: string | null;
  observations?: Record<string, unknown> | unknown[] | null;
  rawResponse?: Record<string, unknown> | null;
  requiresHumanVerification?: boolean;
  createdAt: string;
  completedAt?: string | null;
}

interface BackendOpsMetadata {
  verificationNote?: string;
  resolutionNote?: string;
  rejectionReason?: string;
  rejectedAtIso?: string;
  officerReviewStatus?: OfficerVerificationStatus;
  aiOverrides?: {
    species?: string;
    elephantCount?: number;
    correctedTranscript?: string;
    duplicateOverride?: "CONFIRMED_DUPLICATE" | "NOT_DUPLICATE";
    officerComment?: string;
    overriddenAtIso?: string;
  };
}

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
  reporter?: { id: string; name: string } | null;
  analyses?: BackendAnalysisRow[];
  opsMetadata?: BackendOpsMetadata;
}

interface BackendResponderRow {
  id: string;
  userId: string;
  designation: string;
  division: string;
  status: string;
  currentLatitude?: number | null;
  currentLongitude?: number | null;
  lastLocationAt?: string | null;
  user: BackendUserRef;
}

interface BackendAssignmentRow {
  id: string;
  incidentId: string;
  responderId: string;
  assignedById: string;
  instructions?: string | null;
  status: string;
  acceptedAt?: string | null;
  arrivedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  responder?: BackendResponderRow | null;
  assignedBy?: BackendUserRef | null;
  incident?: { id: string; title?: string } | null;
  opsMetadata?: BackendOpsMetadata;
}

interface BackendIncidentRow {
  id: string;
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  village?: string | null;
  district?: string | null;
  elephantCount?: number | null;
  riskLevel: string;
  status: string;
  verifiedById?: string | null;
  verifiedAt?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  verifiedBy?: BackendUserRef | null;
  reports?: BackendReportRow[];
  assignments?: BackendAssignmentRow[];
  opsMetadata?: BackendOpsMetadata;
}

function buildApiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

function mapErrorCode(status: number): OperationsErrorCode {
  if (status === 401) return "UNAUTHENTICATED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "INVALID_TRANSITION";
  if (status === 400) return "VALIDATION_ERROR";
  return "NETWORK_ERROR";
}

function fail<T>(
  code: OperationsErrorCode,
  message: string,
): OperationsServiceResult<T> {
  return { ok: false, error: { code, message } };
}

async function fetchJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: OperationsServiceError }> {
  try {
    const response = await fetch(buildApiUrl(path), {
      ...init,
      credentials: "include",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    const body = (await response.json().catch(() => null)) as
      | (T & { success?: boolean; message?: string; error?: { message?: string } })
      | null;

    if (!response.ok) {
      const msg =
        body?.message ??
        body?.error?.message ??
        `Request failed with status ${response.status}`;
      return {
        ok: false,
        status: response.status,
        error: { code: mapErrorCode(response.status), message: msg },
      };
    }

    if (!body) {
      return {
        ok: false,
        status: response.status,
        error: { code: "NETWORK_ERROR", message: "Empty response from backend." },
      };
    }

    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      status: 0,
      error: {
        code: "NETWORK_ERROR",
        message: "Unable to reach the officer operations API.",
      },
    };
  }
}

function mapIntToHerdCount(count?: number | null): HerdCountOption {
  if (!count || count < 1) return "UNKNOWN";
  if (count === 1) return "1";
  if (count <= 3) return "2_TO_3";
  if (count <= 6) return "4_TO_6";
  return "7_PLUS";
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
    default:
      return undefined;
  }
}

function mapRiskLevelToPriority(riskLevel: string): IncidentPriority {
  switch (riskLevel) {
    case "CRITICAL":
      return "CRITICAL";
    case "HIGH":
      return "HIGH";
    case "MEDIUM":
      return "MODERATE";
    case "LOW":
      return "LOW";
    default:
      return "UNASSESSED";
  }
}

function mapPriorityToRiskLevel(priority: IncidentPriority): string {
  switch (priority) {
    case "CRITICAL":
      return "CRITICAL";
    case "HIGH":
      return "HIGH";
    case "MODERATE":
      return "MEDIUM";
    case "LOW":
      return "LOW";
    default:
      return "UNKNOWN";
  }
}

function mapIncidentStatusToOperational(status: string): OperationalStatus {
  switch (status) {
    case "OPEN":
    case "UNDER_REVIEW":
      return "OPEN";
    case "VERIFIED":
      return "AWAITING_ASSIGNMENT";
    case "RESPONSE_PLANNED":
      return "ASSIGNED";
    case "RESPONDING":
    case "ESCALATED":
      return "RESPONDING";
    case "RESOLVED":
    case "CLOSED":
      return "RESOLVED";
    default:
      return "OPEN";
  }
}

function mapIncidentStatusToVerification(
  status: string,
  verifiedAt?: string | null,
): OfficerVerificationStatus {
  if (
    verifiedAt ||
    status === "VERIFIED" ||
    status === "RESPONSE_PLANNED" ||
    status === "RESPONDING" ||
    status === "ESCALATED" ||
    status === "RESOLVED" ||
    status === "CLOSED"
  ) {
    return "VERIFIED";
  }
  if (status === "UNDER_REVIEW") {
    return "UNDER_REVIEW";
  }
  return "PENDING_REVIEW";
}

function mapReportStatusToOfficerVerification(
  status: string,
): OfficerVerificationStatus {
  switch (status) {
    case "VERIFIED":
      return "VERIFIED";
    case "PROCESSING":
    case "PENDING_VERIFICATION":
      return "UNDER_REVIEW";
    case "REJECTED":
    case "DUPLICATE":
      return "REJECTED";
    default:
      return "PENDING_REVIEW";
  }
}

function mapReportStatusToCitizenVerification(
  status: string,
): VerificationStatus {
  switch (status) {
    case "VERIFIED":
      return "VERIFIED";
    case "PROCESSING":
    case "PENDING_VERIFICATION":
      return "UNDER_REVIEW";
    case "REJECTED":
    case "DUPLICATE":
      return "UNABLE_TO_VERIFY";
    default:
      return "PENDING_VERIFICATION";
  }
}

function mapResponderAvailability(status: string): ResponderAvailabilityStatus {
  switch (status) {
    case "AVAILABLE":
      return "AVAILABLE";
    case "ASSIGNED":
      return "ASSIGNED";
    case "EN_ROUTE":
    case "ON_SITE":
      return "RESPONDING";
    default:
      return "OFF_DUTY";
  }
}

function mapAssignmentStatus(
  status: string,
): ResponderAssignment["status"] {
  if (status === "REJECTED") return "REJECTED";
  if (status === "CANCELLED") return "CANCELLED";
  if (status === "COMPLETED") return "COMPLETED";
  if (status === "ACCEPTED" || status === "EN_ROUTE" || status === "ON_SITE") {
    return "ACKNOWLEDGED";
  }
  return "ACTIVE";
}

function asObj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function extractVoiceFields(analyses?: BackendAnalysisRow[]) {
  for (const item of analyses ?? []) {
    const raw = asObj(item.rawResponse);
    const obs = asObj(item.observations);
    const src = raw ?? obs;
    if (!src) continue;
    const originalTranscript =
      typeof src.originalTranscript === "string" ? src.originalTranscript : undefined;
    const translatedTranscript =
      typeof src.translatedTranscript === "string"
        ? src.translatedTranscript
        : typeof src.englishOperationalSummary === "string"
          ? src.englishOperationalSummary
          : undefined;
    const odiaSummary =
      typeof src.odiaCitizenSummary === "string" ? src.odiaCitizenSummary : undefined;
    const detectedLanguage =
      typeof src.detectedLanguage === "string" ? src.detectedLanguage : undefined;
    if (originalTranscript || translatedTranscript || odiaSummary) {
      return {
        originalTranscript,
        translatedTranscript,
        odiaSummary,
        detectedLanguage,
        confidence: typeof item.confidence === "number" ? item.confidence : undefined,
      };
    }
  }
  return null;
}

function mapAnalysisToEvidence(
  analyses?: BackendAnalysisRow[],
  reportContext?: {
    hasCoordinates?: boolean;
    linkedReportCount?: number;
    overrides?: BackendOpsMetadata["aiOverrides"];
  },
): EvidenceAssessment {
  const latest = analyses?.[0];
  if (!latest) {
    return {
      status: "NOT_REQUESTED",
      contextualObservations: [],
      limitations: [
        "Click 'Request Gemini Commander Evaluation' or open AI Commander to analyze this incident.",
      ],
      uncertainties: [],
      suggestedVerificationSteps: [
        "Verify sighting location and nearby village proximity before dispatching.",
      ],
      isDemo: false,
    };
  }

  const voiceData = extractVoiceFields(analyses);
  const imageAnalysis = (analyses ?? []).find((a) => {
    const raw = asObj(a.rawResponse);
    return !raw || (typeof raw.originalTranscript !== "string" && typeof raw.odiaCitizenSummary !== "string");
  });

  const baseObs: string[] = latest.summary ? [latest.summary] : [];
  if (Array.isArray(latest.observations)) {
    for (const entry of latest.observations) {
      if (typeof entry === "string" && !baseObs.includes(entry)) {
        baseObs.push(entry);
      }
    }
  }

  return {
    status:
      latest.status === "COMPLETED"
        ? "COMPLETED"
        : latest.status === "FAILED"
          ? "FAILED"
          : latest.status === "PROCESSING"
            ? "PROCESSING"
            : "QUEUED",
    summary: reportContext?.overrides?.officerComment
      ? `${latest.summary ?? ""} [Officer override note: ${reportContext.overrides.officerComment}]`.trim()
      : latest.summary ?? undefined,
    possibleSpecies:
      reportContext?.overrides?.species ??
      (latest.elephantDetected === true
        ? "Asian Elephant (Elephas maximus)"
        : undefined),
    estimatedCountLabel:
      reportContext?.overrides?.elephantCount !== undefined
        ? `${reportContext.overrides.elephantCount} (officer override)`
        : latest.elephantCount !== null && latest.elephantCount !== undefined
          ? `${latest.elephantCount} observed`
          : undefined,
    confidence: typeof latest.confidence === "number" ? latest.confidence : undefined,
    confidenceBreakdown: {
      ...(typeof imageAnalysis?.confidence === "number"
        ? { imageEvidence: imageAnalysis.confidence }
        : typeof latest.confidence === "number"
          ? { imageEvidence: latest.confidence }
          : {}),
      ...(voiceData?.confidence !== undefined
        ? { voiceInterpretation: voiceData.confidence }
        : {}),
      ...(reportContext?.hasCoordinates !== undefined
        ? { locationAccuracy: reportContext.hasCoordinates ? 0.85 : 0.25 }
        : {}),
      ...(typeof latest.confidence === "number"
        ? { reportConsistency: latest.confidence }
        : {}),
      ...(reportContext?.linkedReportCount !== undefined
        ? {
            incidentCorrelation: Math.min(
              0.95,
              0.45 + Math.min(3, reportContext.linkedReportCount) * 0.15,
            ),
          }
        : {}),
    },
    contextualObservations: baseObs,
    limitations: [
      "AI assessment requires human Forest Officer verification before dispatch.",
    ],
    uncertainties: [],
    suggestedVerificationSteps: [
      "Review linked sighting reports, audio transcript, and confirm risk level.",
    ],
    assessedAtIso: latest.completedAt ?? latest.createdAt,
    isDemo: false,
  };
}

function mapResponder(
  row: BackendResponderRow,
  activeAssignmentByResponderId: Map<string, BackendAssignmentRow>,
): ResponderSummary {
  const activeAsg = activeAssignmentByResponderId.get(row.id);
  const unitCode = `UNIT-${row.id.slice(0, 4).toUpperCase()}`;
  return {
    id: row.id,
    unitCode,
    name: row.user?.name ?? row.designation,
    operationalArea: row.division || row.designation,
    availability: mapResponderAvailability(row.status),
    currentIncidentId: activeAsg?.incidentId,
    currentIncidentCode: activeAsg?.incidentId
      ? `INC-${activeAsg.incidentId.slice(0, 6).toUpperCase()}`
      : undefined,
    lastLocationUpdateIso: row.lastLocationAt ?? undefined,
    lastKnownSectorLabel:
      row.currentLatitude !== null &&
      row.currentLatitude !== undefined &&
      row.currentLongitude !== null &&
      row.currentLongitude !== undefined
        ? `${row.currentLatitude.toFixed(4)}° N, ${row.currentLongitude.toFixed(4)}° E`
        : row.division,
    isDemo: false,
  };
}

function mapReportToCitizenSighting(row: BackendReportRow): CitizenSighting {
  const voice = extractVoiceFields(row.analyses);
  const officerVerification =
    row.opsMetadata?.officerReviewStatus ?? mapReportStatusToOfficerVerification(row.status);

  return {
    id: row.id,
    reporterUserId: row.reporterId,
    observedAtIso: row.observedAt,
    submittedAtIso: row.createdAt,
    localityName: row.village?.trim() || row.district?.trim() || "Reported area",
    districtOrBlock: row.district ?? undefined,
    elephantCount: mapIntToHerdCount(row.elephantCount),
    movementDirection: "UNKNOWN",
    description: row.description,
    hasGpsCoordinates:
      Number.isFinite(row.latitude) && Number.isFinite(row.longitude),
    hasPhotoEvidence: Boolean(row.imageUrl),
    photoPreviewUrl: row.imageUrl ?? undefined,
    hasVideoEvidence: Boolean(row.videoUrl),
    videoPreviewUrl: row.videoUrl ?? undefined,
    hasVoiceEvidence: Boolean(row.audioUrl || voice),
    audioPreviewUrl: row.audioUrl ?? undefined,
    voiceTranscript:
      row.opsMetadata?.aiOverrides?.correctedTranscript ?? voice?.originalTranscript,
    voiceTranslatedTranscript: voice?.translatedTranscript,
    odiaSummary: voice?.odiaSummary,
    detectedLanguage: voice?.detectedLanguage,
    verificationStatus: officerVerification,
    citizenVerificationStatus: mapReportStatusToCitizenVerification(row.status),
    officerNote: row.opsMetadata?.verificationNote,
    linkedIncidentId: row.incidentId ?? undefined,
    aiOverrides: row.opsMetadata?.aiOverrides,
    isDemo: false,
  };
}

function mapBackendAssignment(a: BackendAssignmentRow): ResponderAssignment {
  return {
    id: a.id,
    incidentId: a.incidentId,
    responderId: a.responderId,
    unitCode: `UNIT-${a.responderId.slice(0, 4).toUpperCase()}`,
    responderName:
      a.responder?.user?.name ?? a.responder?.designation ?? "Assigned Unit",
    status: mapAssignmentStatus(a.status),
    instructions: a.instructions ?? "Proceed to verified incident area.",
    assignedAtIso: a.createdAt,
    assignedBy: a.assignedBy?.name ?? "Forest Officer",
    acknowledgedAtIso: a.acceptedAt ?? undefined,
    acceptedAtIso: a.acceptedAt ?? undefined,
    arrivedAtIso: a.arrivedAt ?? undefined,
    completedAtIso: a.completedAt ?? undefined,
    rejectionReason: a.opsMetadata?.rejectionReason,
    isDemo: false,
  };
}

function mapIncident(
  row: BackendIncidentRow,
  linkedReports: BackendReportRow[],
  assignmentsForIncident: BackendAssignmentRow[],
): Incident {
  const assignmentHistory = assignmentsForIncident.map(mapBackendAssignment);
  const activeRaw = assignmentsForIncident.find((a) =>
    ["PENDING", "ACCEPTED", "EN_ROUTE", "ON_SITE"].includes(a.status),
  );
  const activeAssignment = activeRaw ? mapBackendAssignment(activeRaw) : undefined;

  const firstAnalysis = linkedReports.flatMap((r) => r.analyses ?? []);
  const latestOverrides = linkedReports.find((r) => r.opsMetadata?.aiOverrides)?.opsMetadata
    ?.aiOverrides;
  const verificationNote =
    row.opsMetadata?.verificationNote ??
    linkedReports.find((r) => r.opsMetadata?.verificationNote)?.opsMetadata?.verificationNote;

  return {
    id: row.id,
    code: `INC-${row.id.slice(0, 6).toUpperCase()}`,
    title: row.title,
    generalLocation: row.village?.trim() || row.district?.trim() || "Odisha Forest Sector",
    districtOrArea: row.district?.trim() || row.village?.trim() || "Odisha Division",
    coordinatesLabel: `${row.latitude.toFixed(4)}° N, ${row.longitude.toFixed(4)}° E`,
    observedAtIso: linkedReports[0]?.observedAt ?? row.createdAt,
    reportedAtIso: row.createdAt,
    updatedAtIso: row.updatedAt,
    priority: mapRiskLevelToPriority(row.riskLevel),
    verificationStatus: mapIncidentStatusToVerification(row.status, row.verifiedAt),
    operationalStatus: mapIncidentStatusToOperational(row.status),
    sourceType: linkedReports.length > 0 ? "CITIZEN_REPORT" : "OFFICER_LOG",
    elephantCount: mapIntToHerdCount(row.elephantCount),
    movementDirection: "UNKNOWN",
    summary: row.description,
    associatedReportIds: linkedReports.map((r) => r.id),
    primaryReportId: linkedReports[0]?.id,
    assignedResponderId: activeAssignment?.responderId,
    activeAssignment,
    assignmentHistory,
    verificationNote,
    resolutionNote: row.opsMetadata?.resolutionNote,
    evidenceAssessment: mapAnalysisToEvidence(firstAnalysis, {
      hasCoordinates: Number.isFinite(row.latitude) && Number.isFinite(row.longitude),
      linkedReportCount: linkedReports.length,
      overrides: latestOverrides,
    }),
    relatedSightings: linkedReports.map((r) => ({
      id: r.id,
      reportId: r.id,
      observedAtIso: r.observedAt,
      localityName: r.village?.trim() || r.district?.trim() || "Reported area",
      elephantCount: mapIntToHerdCount(r.elephantCount),
      verificationStatus: mapReportStatusToOfficerVerification(r.status),
      associationReason: "Linked citizen sighting report",
      associationStatus: "CONFIRMED",
      description: r.description,
      isDemo: false,
    })),
    settlementExposures: row.village
      ? [
          {
            id: `exp-${row.id}`,
            settlementName: row.village,
            generalLocation: row.district ?? "Adjacent buffer zone",
            estimatedProximityLabel: "Within local incident sector",
            exposureAssessment: "Pending spatial village radius verification",
            assessedAtIso: row.updatedAt,
            dataSource: "Incident locality metadata",
            uncertaintyNote:
              "Connect PostGIS villages table for exact geodesic buffer distance.",
            isDemo: false,
          },
        ]
      : [],
    isDemo: false,
  };
}

function mapPendingReportAsIncident(row: BackendReportRow): Incident {
  return {
    id: `${REPORT_PREFIX}${row.id}`,
    code: `RPT-${row.id.slice(0, 6).toUpperCase()}`,
    title: `Pending Sighting: ${row.village?.trim() || row.district?.trim() || "Odisha Sector"}`,
    generalLocation: row.village?.trim() || row.district?.trim() || "Reported area",
    districtOrArea: row.district?.trim() || row.village?.trim() || "Odisha Division",
    coordinatesLabel: `${row.latitude.toFixed(4)}° N, ${row.longitude.toFixed(4)}° E`,
    observedAtIso: row.observedAt,
    reportedAtIso: row.createdAt,
    updatedAtIso: row.createdAt,
    priority: "UNASSESSED",
    verificationStatus:
      row.opsMetadata?.officerReviewStatus ?? mapReportStatusToOfficerVerification(row.status),
    operationalStatus: "OPEN",
    sourceType: "CITIZEN_REPORT",
    elephantCount: mapIntToHerdCount(row.elephantCount),
    movementDirection: "UNKNOWN",
    summary: row.description,
    associatedReportIds: [row.id],
    primaryReportId: row.id,
    verificationNote: row.opsMetadata?.verificationNote,
    evidenceAssessment: mapAnalysisToEvidence(row.analyses, {
      hasCoordinates: Number.isFinite(row.latitude) && Number.isFinite(row.longitude),
      linkedReportCount: 1,
      overrides: row.opsMetadata?.aiOverrides,
    }),
    relatedSightings: [],
    settlementExposures: [],
    isDemo: false,
  };
}

function buildEvents(
  incidents: readonly Incident[],
  assignments: readonly BackendAssignmentRow[],
): IncidentEvent[] {
  const events: IncidentEvent[] = [];

  for (const inc of incidents) {
    events.push({
      id: `evt-created-${inc.id}`,
      incidentId: inc.id,
      type:
        inc.sourceType === "CITIZEN_REPORT"
          ? "SIGHTING_RECEIVED"
          : "INCIDENT_LOGGED",
      timestampIso: inc.reportedAtIso,
      actorType: inc.sourceType === "CITIZEN_REPORT" ? "CITIZEN" : "OFFICER",
      actorLabel:
        inc.sourceType === "CITIZEN_REPORT" ? "Citizen Reporter" : "Forest Officer",
      title:
        inc.sourceType === "CITIZEN_REPORT"
          ? "Sighting report received"
          : "Incident logged",
      description: inc.summary,
      isDemo: false,
    });

    if (inc.verificationStatus === "VERIFIED") {
      events.push({
        id: `evt-verified-${inc.id}`,
        incidentId: inc.id,
        type: "VERIFICATION_UPDATED",
        timestampIso: inc.updatedAtIso,
        actorType: "OFFICER",
        actorLabel: "Forest Officer",
        title: "Incident verified",
        description: `Verified with ${inc.priority} priority.`,
        isDemo: false,
      });
    }
  }

  for (const asg of assignments) {
    events.push({
      id: `evt-asg-${asg.id}`,
      incidentId: asg.incidentId,
      type: "RESPONDER_ASSIGNED",
      timestampIso: asg.createdAt,
      actorType: "OFFICER",
      actorLabel: asg.assignedBy?.name ?? "Forest Officer",
      title: `Patrol unit assigned (${asg.status})`,
      description: asg.instructions ?? "Field response unit dispatched.",
      referenceId: asg.id,
      isDemo: false,
    });
    if (asg.acceptedAt) {
      events.push({
        id: `evt-asg-acc-${asg.id}`,
        incidentId: asg.incidentId,
        type: "STATUS_UPDATED",
        timestampIso: asg.acceptedAt,
        actorType: "RESPONDER",
        actorLabel: asg.responder?.user?.name ?? "Field Responder",
        title: "Assignment accepted by responder",
        description: "Patrol team acknowledged dispatch.",
        referenceId: asg.id,
        isDemo: false,
      });
    }
    if (asg.arrivedAt) {
      events.push({
        id: `evt-asg-arr-${asg.id}`,
        incidentId: asg.incidentId,
        type: "STATUS_UPDATED",
        timestampIso: asg.arrivedAt,
        actorType: "RESPONDER",
        actorLabel: asg.responder?.user?.name ?? "Field Responder",
        title: "Responder arrived on site",
        description: "Field unit confirmed perimeter arrival.",
        referenceId: asg.id,
        isDemo: false,
      });
    }
    if (asg.opsMetadata?.rejectionReason) {
      events.push({
        id: `evt-asg-rej-${asg.id}`,
        incidentId: asg.incidentId,
        type: "STATUS_UPDATED",
        timestampIso: asg.opsMetadata.rejectedAtIso ?? asg.updatedAt,
        actorType: "RESPONDER",
        actorLabel: asg.responder?.user?.name ?? "Field Responder",
        title: "Assignment rejected (reassessment triggered)",
        description: asg.opsMetadata.rejectionReason,
        referenceId: asg.id,
        isDemo: false,
      });
    }
    if (asg.completedAt) {
      events.push({
        id: `evt-asg-done-${asg.id}`,
        incidentId: asg.incidentId,
        type: "STATUS_UPDATED",
        timestampIso: asg.completedAt,
        actorType: "RESPONDER",
        actorLabel: asg.responder?.user?.name ?? "Field Responder",
        title: "Field assignment completed",
        description: "Patrol deployment marked complete.",
        referenceId: asg.id,
        isDemo: false,
      });
    }
  }

  return events.sort(
    (a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso),
  );
}

/**
 * Production Officer Operations adapter wired to Member 2's REST APIs
 * (`/api/v1/incidents`, `/api/v1/reports`, `/api/v1/responders`, `/api/v1/assignments`)
 * and Member 4's Gemini Commander (`/api/commander/evaluate`).
 */
export class ApiOperationsAdapter implements OperationsAdapter {
  public readonly mode = "backend" as const;

  public async loadWorkspace(): Promise<
    OperationsServiceResult<OperationsWorkspaceSnapshot>
  > {
    const [incRes, repRes, respRes, asgRes] = await Promise.all([
      fetchJson<{ incidents: BackendIncidentRow[] }>(
        `${API_ENDPOINTS.incidents.list}?limit=100`,
      ),
      fetchJson<{ reports: BackendReportRow[] }>(
        `${API_ENDPOINTS.reports.list}?limit=100`,
      ),
      fetchJson<{ responders: BackendResponderRow[] }>(
        `${API_ENDPOINTS.responders.list}?limit=100`,
      ),
      fetchJson<{ assignments: BackendAssignmentRow[] }>(
        `${API_ENDPOINTS.assignments.list}?limit=100`,
      ),
    ]);

    if (!incRes.ok) return { ok: false, error: incRes.error };

    const rawIncidents = incRes.data.incidents ?? [];
    const rawReports = repRes.ok ? (repRes.data.reports ?? []) : [];
    const rawResponders = respRes.ok ? (respRes.data.responders ?? []) : [];
    const rawAssignments = asgRes.ok ? (asgRes.data.assignments ?? []) : [];

    const reportsByIncident = new Map<string, BackendReportRow[]>();
    const pendingUnlinkedReports: BackendReportRow[] = [];

    for (const r of rawReports) {
      if (r.incidentId) {
        const list = reportsByIncident.get(r.incidentId) ?? [];
        list.push(r);
        reportsByIncident.set(r.incidentId, list);
      } else if (
        r.status === "SUBMITTED" ||
        r.status === "PENDING_VERIFICATION" ||
        r.status === "PROCESSING"
      ) {
        pendingUnlinkedReports.push(r);
      }
    }

    const assignmentsByIncident = new Map<string, BackendAssignmentRow[]>();
    const activeAssignmentByResponder = new Map<string, BackendAssignmentRow>();

    for (const a of rawAssignments) {
      const list = assignmentsByIncident.get(a.incidentId) ?? [];
      list.push(a);
      assignmentsByIncident.set(a.incidentId, list);
      if (["PENDING", "ACCEPTED", "EN_ROUTE", "ON_SITE"].includes(a.status)) {
        activeAssignmentByResponder.set(a.responderId, a);
      }
    }

    const mappedIncidents = [
      ...pendingUnlinkedReports.map(mapPendingReportAsIncident),
      ...rawIncidents.map((inc) =>
        mapIncident(
          inc,
          reportsByIncident.get(inc.id) ?? [],
          assignmentsByIncident.get(inc.id) ?? [],
        ),
      ),
    ];

    return {
      ok: true,
      data: {
        incidents: mappedIncidents,
        sightings: rawReports.map(mapReportToCitizenSighting),
        responders: rawResponders.map((r) =>
          mapResponder(r, activeAssignmentByResponder),
        ),
        events: buildEvents(mappedIncidents, rawAssignments),
      },
    };
  }

  public async getIncidentDetail(
    incidentIdOrCode: string,
  ): Promise<OperationsServiceResult<Incident>> {
    if (incidentIdOrCode.startsWith(REPORT_PREFIX)) {
      const reportId = incidentIdOrCode.slice(REPORT_PREFIX.length);
      const repRes = await fetchJson<{ report: BackendReportRow }>(
        API_ENDPOINTS.reports.byId(reportId),
      );
      if (!repRes.ok) return { ok: false, error: repRes.error };
      return { ok: true, data: mapPendingReportAsIncident(repRes.data.report) };
    }

    const res = await fetchJson<{ incident: BackendIncidentRow }>(
      API_ENDPOINTS.incidents.byId(incidentIdOrCode),
    );
    if (!res.ok) return { ok: false, error: res.error };

    const inc = res.data.incident;
    return {
      ok: true,
      data: mapIncident(inc, inc.reports ?? [], inc.assignments ?? []),
    };
  }

  public async updateVerificationStatus(params: {
    incidentId: string;
    verificationStatus: OfficerVerificationStatus;
    note?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    // Pending citizen sighting report -> verify/reject/review via Member 2 /reports/[id]/verify
    if (params.incidentId.startsWith(REPORT_PREFIX)) {
      const reportId = params.incidentId.slice(REPORT_PREFIX.length);
      if (
        params.verificationStatus === "UNDER_REVIEW" ||
        params.verificationStatus === "MORE_INFO_REQUIRED" ||
        params.verificationStatus === "UNABLE_TO_VERIFY"
      ) {
        const res = await fetchJson<{ report: BackendReportRow }>(
          API_ENDPOINTS.reports.verify(reportId),
          {
            method: "PATCH",
            body: JSON.stringify({
              decision: "REVIEW",
              reviewStatus: params.verificationStatus,
              ...(params.note?.trim() ? { note: params.note.trim() } : {}),
            }),
          },
        );
        if (!res.ok) return { ok: false, error: res.error };
        return this.getIncidentDetail(params.incidentId);
      }

      if (params.verificationStatus === "REJECTED") {
        const res = await fetchJson<{ report: BackendReportRow }>(
          API_ENDPOINTS.reports.verify(reportId),
          {
            method: "PATCH",
            body: JSON.stringify({
              decision: "REJECT",
              ...(params.note?.trim() ? { note: params.note.trim() } : {}),
            }),
          },
        );
        if (!res.ok) return { ok: false, error: res.error };
        return {
          ok: true,
          data: mapPendingReportAsIncident(res.data.report),
        };
      }

      if (params.verificationStatus !== "VERIFIED") {
        return fail(
          "INVALID_TRANSITION",
          "Backend report verification supports VERIFIED, REJECTED, UNDER_REVIEW, MORE_INFO_REQUIRED, or UNABLE_TO_VERIFY.",
        );
      }

      const detail = await this.getIncidentDetail(params.incidentId);
      const fallbackTitle =
        detail.ok && detail.data.generalLocation
          ? `Elephant Incident near ${detail.data.generalLocation}`
          : "Verified Elephant Sighting Incident";

      const verifyRes = await fetchJson<{
        incident: BackendIncidentRow;
        report: BackendReportRow;
      }>(API_ENDPOINTS.reports.verify(reportId), {
        method: "PATCH",
        body: JSON.stringify({
          decision: "VERIFY",
          title: fallbackTitle.slice(0, 200),
          riskLevel: "MEDIUM",
          ...(params.note?.trim() ? { note: params.note.trim() } : {}),
        }),
      });
      if (!verifyRes.ok) return { ok: false, error: verifyRes.error };
      return this.getIncidentDetail(verifyRes.data.incident.id);
    }

    // Existing Incident row -> transition via /incidents/[id]/status
    const detailRes = await fetchJson<{ incident: BackendIncidentRow }>(
      API_ENDPOINTS.incidents.byId(params.incidentId),
    );
    if (!detailRes.ok) return { ok: false, error: detailRes.error };

    const currentStatus = detailRes.data.incident.status;

    if (params.verificationStatus === "UNDER_REVIEW") {
      if (currentStatus === "OPEN") {
        const patchRes = await fetchJson(
          API_ENDPOINTS.incidents.status(params.incidentId),
          {
            method: "PATCH",
            body: JSON.stringify({
              status: "UNDER_REVIEW",
              ...(params.note?.trim() ? { verificationNote: params.note.trim() } : {}),
            }),
          },
        );
        if (!patchRes.ok) return { ok: false, error: patchRes.error };
      }
      return this.getIncidentDetail(params.incidentId);
    }

    if (params.verificationStatus === "VERIFIED") {
      if (currentStatus === "OPEN") {
        const step1 = await fetchJson(
          API_ENDPOINTS.incidents.status(params.incidentId),
          {
            method: "PATCH",
            body: JSON.stringify({ status: "UNDER_REVIEW" }),
          },
        );
        if (!step1.ok) return { ok: false, error: step1.error };
      }

      if (currentStatus === "OPEN" || currentStatus === "UNDER_REVIEW") {
        const step2 = await fetchJson(
          API_ENDPOINTS.incidents.status(params.incidentId),
          {
            method: "PATCH",
            body: JSON.stringify({
              status: "VERIFIED",
              ...(params.note?.trim() ? { verificationNote: params.note.trim() } : {}),
            }),
          },
        );
        if (!step2.ok) return { ok: false, error: step2.error };
      }
      return this.getIncidentDetail(params.incidentId);
    }

    return fail(
      "INVALID_TRANSITION",
      `Verification status ${params.verificationStatus} is not supported for verified incidents in the backend lifecycle.`,
    );
  }

  public async updatePriority(params: {
    incidentId: string;
    priority: IncidentPriority;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (params.incidentId.startsWith(REPORT_PREFIX)) {
      return fail(
        "INVALID_TRANSITION",
        "Verify the citizen sighting report first to set operational incident risk.",
      );
    }

    const res = await fetchJson(API_ENDPOINTS.incidents.risk(params.incidentId), {
      method: "PATCH",
      body: JSON.stringify({ riskLevel: mapPriorityToRiskLevel(params.priority) }),
    });
    if (!res.ok) return { ok: false, error: res.error };

    return this.getIncidentDetail(params.incidentId);
  }

  public async updateOperationalStatus(params: {
    incidentId: string;
    operationalStatus: OperationalStatus;
    resolutionNote?: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (params.incidentId.startsWith(REPORT_PREFIX)) {
      return fail(
        "INVALID_TRANSITION",
        "Verify the pending sighting report before changing operational status.",
      );
    }

    const targetStatusMap: Record<OperationalStatus, string> = {
      OPEN: "UNDER_REVIEW",
      AWAITING_ASSIGNMENT: "VERIFIED",
      ASSIGNED: "RESPONSE_PLANNED",
      RESPONDING: "RESPONDING",
      MONITORING: "ESCALATED",
      RESOLVED: "RESOLVED",
    };

    const nextStatus = targetStatusMap[params.operationalStatus];
    const res = await fetchJson(
      API_ENDPOINTS.incidents.status(params.incidentId),
      {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          ...(params.resolutionNote?.trim()
            ? { resolutionNote: params.resolutionNote.trim() }
            : {}),
        }),
      },
    );
    if (!res.ok) return { ok: false, error: res.error };

    return this.getIncidentDetail(params.incidentId);
  }

  public async assignResponder(params: {
    incidentId: string;
    responderId: string;
    instructions: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (params.incidentId.startsWith(REPORT_PREFIX)) {
      return fail(
        "INVALID_TRANSITION",
        "Verify the pending sighting report first before assigning a patrol unit.",
      );
    }

    const res = await fetchJson(API_ENDPOINTS.assignments.create, {
      method: "POST",
      body: JSON.stringify({
        incidentId: params.incidentId,
        responderId: params.responderId,
        instructions:
          params.instructions.trim().length >= 5
            ? params.instructions.trim()
            : "Proceed to incident coordinates and assess corridor.",
      }),
    });
    if (!res.ok) return { ok: false, error: res.error };

    return this.getIncidentDetail(params.incidentId);
  }

  public async updateRelatedSighting(params: {
    incidentId: string;
    relatedSightingId: string;
    status: Exclude<RelatedSightingStatus, "SUGGESTED">;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    await fetchJson(API_ENDPOINTS.ai.correlations, {
      method: "PATCH",
      body: JSON.stringify({
        correlationId: params.relatedSightingId,
        reviewStatus: params.status === "CONFIRMED" ? "LINKED" : "DISMISSED",
        reviewNotes: `Reviewed by ${params.actor.fullName} from Incident Detail panel`,
      }),
    }).catch(() => null);
    return this.getIncidentDetail(params.incidentId);
  }

  public async requestDemoAssessmentPreview(params: {
    incidentId: string;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    if (params.incidentId.startsWith(REPORT_PREFIX)) {
      return fail(
        "INVALID_TRANSITION",
        "Verify the pending sighting report first so it becomes an incident before running AI Commander evaluation.",
      );
    }

    const rawDetail = await fetchJson<{ incident: BackendIncidentRow }>(
      API_ENDPOINTS.incidents.byId(params.incidentId),
    );
    if (!rawDetail.ok) return { ok: false, error: rawDetail.error };

    const rawInc = rawDetail.data.incident;
    const mapped = mapIncident(
      rawInc,
      rawInc.reports ?? [],
      rawInc.assignments ?? [],
    );

    const summaryRes = await fetchJson<{
      success?: boolean;
      fallbackUsed?: boolean;
      data?: {
        shortSummary?: string;
        detailedSummary?: string;
        confirmedFacts?: Array<{ statement: string; source: string }>;
        uncertainties?: string[];
        recommendedOfficerAttention?: string[];
        generatedAt?: string;
      };
    }>(API_ENDPOINTS.ai.incidentSummary(rawInc.id), {
      method: "POST",
      body: JSON.stringify({ triggerReason: "MANUAL_REGENERATION" }),
    });

    if (summaryRes.ok && summaryRes.data?.data?.shortSummary) {
      const sum = summaryRes.data.data;
      return {
        ok: true,
        data: {
          ...mapped,
          evidenceAssessment: {
            status: "COMPLETED",
            summary: sum.detailedSummary ?? sum.shortSummary,
            contextualObservations: (sum.confirmedFacts ?? []).map(
              (f) => `${f.statement} (${f.source})`,
            ),
            limitations: summaryRes.data.fallbackUsed
              ? ["Generated via deterministic fallback while Gemini is unavailable."]
              : [],
            uncertainties: sum.uncertainties ?? [],
            suggestedVerificationSteps:
              sum.recommendedOfficerAttention && sum.recommendedOfficerAttention.length > 0
                ? sum.recommendedOfficerAttention
                : [
                    "Officer approval required before dispatching any recommended patrol unit.",
                  ],
            assessedAtIso: sum.generatedAt ?? new Date().toISOString(),
            isDemo: false,
          },
        },
      };
    }

    const commanderRes = await fetchJson<{
      status: string;
      reason?: string;
      recommendation?: {
        situationSummary?: string;
        reasoning?: string;
        recommendedActions?: Array<{ actionType: string; description: string }>;
        responseOptions?: Array<{ title: string; description: string }>;
        createdAt?: string;
      };
    }>(API_ENDPOINTS.commander.evaluate, {
      method: "POST",
      body: JSON.stringify({
        eventId: `evt-${rawInc.id}-${Date.now()}`,
        eventType: "SIGHTING_VERIFIED",
        timestamp: new Date().toISOString(),
        incidentId: rawInc.id,
        payload: {
          sightingId: rawInc.reports?.[0]?.id ?? rawInc.id,
          verifiedByOfficerId: params.actor.id,
          location: { lat: rawInc.latitude, lng: rawInc.longitude },
          ...(rawInc.elephantCount ? { herdSizeEstimate: rawInc.elephantCount } : {}),
          notes: rawInc.description,
        },
      }),
    });

    if (!commanderRes.ok) {
      return {
        ok: true,
        data: {
          ...mapped,
          evidenceAssessment: {
            ...mapped.evidenceAssessment,
            status: "FAILED",
            errorReason: commanderRes.error.message,
          },
        },
      };
    }

    if (commanderRes.data.status === "IGNORED") {
      return {
        ok: true,
        data: {
          ...mapped,
          evidenceAssessment: {
            ...mapped.evidenceAssessment,
            status: "INSUFFICIENT_EVIDENCE",
            summary:
              commanderRes.data.reason ??
              "Commander deferred evaluation until this incident reaches a verifiable event state.",
          },
        },
      };
    }
    const rec = commanderRes.data.recommendation;
    if (!rec) {
      return { ok: true, data: mapped };
    }

    return {
      ok: true,
      data: {
        ...mapped,
        evidenceAssessment: {
          status: "COMPLETED",
          summary: rec.situationSummary ?? rec.reasoning,
          contextualObservations: (rec.recommendedActions ?? []).map(
            (a) => `${a.actionType}: ${a.description}`,
          ),
          limitations: rec.reasoning ? [rec.reasoning] : [],
          uncertainties: [],
          suggestedVerificationSteps: [
            "Officer approval required before dispatching any recommended patrol unit.",
          ],
          assessedAtIso: rec.createdAt ?? new Date().toISOString(),
          isDemo: false,
        },
      },
    };
  }

  public async createOfficerIncident(params: {
    draft: LogIncidentDraft;
    actor: AuthenticatedUser;
  }): Promise<OperationsServiceResult<Incident>> {
    const res = await fetchJson<{ incident: BackendIncidentRow }>(
      API_ENDPOINTS.incidents.list,
      {
        method: "POST",
        body: JSON.stringify({
          title: params.draft.title.trim(),
          description: params.draft.description.trim(),
          village: params.draft.localityName.trim(),
          district: params.draft.districtOrBlock.trim(),
          elephantCount: mapHerdCountToInt(params.draft.elephantCount),
          riskLevel: mapPriorityToRiskLevel(params.draft.initialPriority),
          verifyAtCreation: params.draft.verifyAtCreation,
        }),
      },
    );

    if (!res.ok) return { ok: false, error: res.error };
    return this.getIncidentDetail(res.data.incident.id);
  }
}
