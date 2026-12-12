import {
  DEMO_INCIDENT_EVENTS,
  DEMO_INCIDENTS,
  DEMO_OFFICER_SIGHTINGS,
  DEMO_RESPONDERS,
} from "@/data/mock/operations-data";
import {
  mapOfficerDecisionToCitizenStatus,
} from "@/config/officer-statuses";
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
  SightingDraft,
  SightingReport,
} from "@/types";
import { validateOperationalTransition } from "./lifecycle";

/**
 * Shared in-memory development-only demonstration store connecting Citizen sighting
 * reports and Forest Officer incident management within the active browser session.
 *
 * Security & privacy constraints:
 * - Strictly active only in development when IS_DEMO_AUTH_ENABLED is true.
 * - Session-uploaded photo/audio preview URLs and GPS flags live ONLY in JS memory
 *   and are NEVER persisted to localStorage or sessionStorage.
 */

interface SharedDemoState {
  incidents: Incident[];
  sightings: CitizenSighting[];
  responders: ResponderSummary[];
  events: IncidentEvent[];
  reportSequence: number;
  incidentSequence: number;
  eventSequence: number;
  assignmentSequence: number;
}

const state: SharedDemoState = {
  incidents: DEMO_INCIDENTS.map((inc) => ({ ...inc })),
  sightings: DEMO_OFFICER_SIGHTINGS.map((s) => ({ ...s })),
  responders: DEMO_RESPONDERS.map((r) => ({ ...r })),
  events: DEMO_INCIDENT_EVENTS.map((e) => ({ ...e })),
  reportSequence: 1042,
  incidentSequence: 2041,
  eventSequence: 100,
  assignmentSequence: 300,
};

function createEventId(): string {
  state.eventSequence += 1;
  return `evt-${state.eventSequence}`;
}

function toCitizenReport(sighting: CitizenSighting): SightingReport {
  const mapped = mapOfficerDecisionToCitizenStatus(
    sighting.verificationStatus,
    findIncidentOperationalStatus(sighting.linkedIncidentId),
  );

  return {
    id: sighting.id,
    reporterUserId: sighting.reporterUserId,
    observedAtIso: sighting.observedAtIso,
    submittedAtIso: sighting.submittedAtIso,
    elephantCount: sighting.elephantCount,
    localityName: sighting.localityName,
    districtOrBlock: sighting.districtOrBlock,
    hasGpsCoordinates: sighting.hasGpsCoordinates,
    gpsAccuracyMeters: sighting.gpsAccuracyMeters,
    movementDirection: sighting.movementDirection,
    description: sighting.description,
    hasPhotoEvidence: sighting.hasPhotoEvidence,
    hasVoiceEvidence: sighting.hasVoiceEvidence,
    voiceDurationSeconds: sighting.voiceDurationSeconds,
    submissionStatus: "DEMO_SUBMITTED",
    verificationStatus: mapped.verificationStatus,
    reportStatus: mapped.reportStatus,
    officerNote: sighting.officerNote,
    isDemo: true,
  };
}

function findIncidentOperationalStatus(
  incidentId?: string,
): OperationalStatus {
  if (!incidentId) return "OPEN";
  return (
    state.incidents.find((inc) => inc.id === incidentId)?.operationalStatus ??
    "OPEN"
  );
}

function syncLinkedSightingsFromIncident(
  incident: Incident,
  note?: string,
): void {
  state.sightings = state.sightings.map((sighting) => {
    const isLinked =
      sighting.linkedIncidentId === incident.id ||
      incident.associatedReportIds.includes(sighting.id);

    if (!isLinked) return sighting;

    const mapped = mapOfficerDecisionToCitizenStatus(
      incident.verificationStatus,
      incident.operationalStatus,
    );

    return {
      ...sighting,
      linkedIncidentId: incident.id,
      verificationStatus: incident.verificationStatus,
      citizenVerificationStatus: mapped.verificationStatus,
      officerNote:
        note !== undefined ? note : incident.verificationNote ?? sighting.officerNote,
    };
  });
}

export function getDemoCitizenReportsForUser(
  userId: string,
): readonly SightingReport[] {
  return state.sightings
    .filter((s) => s.reporterUserId === userId)
    .map(toCitizenReport)
    .sort((a, b) => Date.parse(b.submittedAtIso) - Date.parse(a.submittedAtIso));
}

export function submitDemoCitizenSighting(
  draft: SightingDraft,
  user: AuthenticatedUser,
): SightingReport {
  state.reportSequence += 1;
  state.incidentSequence += 1;

  const nowIso = new Date().toISOString();
  const reportId = `DEMO-RPT-${state.reportSequence}`;
  const incidentCode = `INC-${state.incidentSequence}`;
  const incidentId = incidentCode.toLowerCase();

  const newSighting: CitizenSighting = {
    id: reportId,
    reporterUserId: user.id,
    observedAtIso: draft.observedAtIso,
    submittedAtIso: nowIso,
    localityName: draft.location.localityName.trim(),
    districtOrBlock: draft.location.districtOrBlock?.trim() || "Dhenkanal",
    elephantCount: draft.elephantCount,
    movementDirection: draft.movementDirection,
    description: draft.description.trim() || undefined,
    hasGpsCoordinates: Boolean(draft.location.gps),
    gpsAccuracyMeters: draft.location.gps?.accuracyMeters,
    hasPhotoEvidence: Boolean(draft.evidence.image),
    photoPreviewUrl: draft.evidence.image?.previewUrl,
    photoFileName: draft.evidence.image?.fileName,
    photoMimeType: draft.evidence.image?.mimeType,
    hasVoiceEvidence: Boolean(draft.evidence.audio),
    audioPreviewUrl: draft.evidence.audio?.previewUrl,
    voiceDurationSeconds: draft.evidence.audio?.durationSeconds,
    verificationStatus: "PENDING_REVIEW",
    citizenVerificationStatus: "PENDING_VERIFICATION",
    linkedIncidentId: incidentId,
    isDemo: true,
    isSampleAsset: false,
  };

  const newIncident: Incident = {
    id: incidentId,
    code: incidentCode,
    title: `Incoming citizen sighting near ${newSighting.localityName}`,
    generalLocation: newSighting.localityName,
    districtOrArea: newSighting.districtOrBlock ?? "Dhenkanal",
    observedAtIso: newSighting.observedAtIso,
    reportedAtIso: nowIso,
    updatedAtIso: nowIso,
    priority: "UNASSESSED",
    verificationStatus: "PENDING_REVIEW",
    operationalStatus: "AWAITING_ASSIGNMENT",
    sourceType: "CITIZEN_REPORT",
    elephantCount: newSighting.elephantCount,
    movementDirection: newSighting.movementDirection,
    summary:
      newSighting.description ??
      "Citizen sighting submitted via community portal. Awaiting officer verification.",
    associatedReportIds: [reportId],
    primaryReportId: reportId,
    evidenceAssessment: {
      status:
        newSighting.hasPhotoEvidence || newSighting.hasVoiceEvidence
          ? "NOT_REQUESTED"
          : "INSUFFICIENT_EVIDENCE",
      contextualObservations: [],
      limitations: [
        newSighting.hasPhotoEvidence || newSighting.hasVoiceEvidence
          ? "Evidence analysis has not been requested yet in demo mode."
          : "No image uploaded with this sighting.",
      ],
      uncertainties: [
        "Initial submission has not yet been reviewed by a forest officer.",
      ],
      suggestedVerificationSteps: [
        "Review sighting details and citizen-supplied locality.",
      ],
      isDemo: true,
    },
    relatedSightings: [],
    settlementExposures: [],
    isDemo: true,
  };

  const incomingEvent: IncidentEvent = {
    id: createEventId(),
    incidentId,
    type: "SIGHTING_RECEIVED",
    timestampIso: nowIso,
    actorType: "CITIZEN",
    actorLabel: "Community report",
    title: "Citizen sighting received",
    description: `Report ${reportId} received for ${newSighting.localityName}. Queued for officer review.`,
    referenceId: incidentCode,
    isDemo: true,
  };

  state.sightings = [newSighting, ...state.sightings];
  state.incidents = [newIncident, ...state.incidents];
  state.events = [incomingEvent, ...state.events];

  return toCitizenReport(newSighting);
}

export function getDemoOperationsSnapshot() {
  return {
    incidents: [...state.incidents].sort(
      (a, b) => Date.parse(b.reportedAtIso) - Date.parse(a.reportedAtIso),
    ),
    sightings: [...state.sightings],
    responders: [...state.responders],
    events: [...state.events].sort(
      (a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso),
    ),
  };
}

export function findDemoIncident(idOrCode: string): Incident | undefined {
  const normalized = idOrCode.trim().toLowerCase();
  return state.incidents.find(
    (inc) =>
      inc.id.toLowerCase() === normalized || inc.code.toLowerCase() === normalized,
  );
}

function replaceIncident(updated: Incident): Incident {
  state.incidents = state.incidents.map((inc) =>
    inc.id === updated.id ? updated : inc,
  );
  return updated;
}

export function updateDemoVerification(params: {
  incidentId: string;
  verificationStatus: OfficerVerificationStatus;
  note?: string;
  actor: AuthenticatedUser;
}): { ok: true; data: Incident } | { ok: false; error: string } {
  const current = findDemoIncident(params.incidentId);
  if (!current) return { ok: false, error: "Incident record not found." };

  const nowIso = new Date().toISOString();
  const trimmedNote = params.note?.trim() || undefined;

  let nextOperational = current.operationalStatus;
  if (
    params.verificationStatus === "VERIFIED" &&
    current.operationalStatus === "OPEN"
  ) {
    nextOperational = "AWAITING_ASSIGNMENT";
  }

  const updated: Incident = {
    ...current,
    verificationStatus: params.verificationStatus,
    operationalStatus: nextOperational,
    verificationNote: trimmedNote ?? current.verificationNote,
    updatedAtIso: nowIso,
  };

  replaceIncident(updated);
  syncLinkedSightingsFromIncident(updated, trimmedNote);

  const eventTitleMap: Record<OfficerVerificationStatus, string> = {
    PENDING_REVIEW: "Returned to pending review",
    UNDER_REVIEW: "Officer started review",
    VERIFIED: "Incident report verified",
    MORE_INFO_REQUIRED: "More information requested",
    UNABLE_TO_VERIFY: "Marked unable to verify",
    REJECTED: "Report rejected by officer",
  };

  state.events = [
    {
      id: createEventId(),
      incidentId: current.id,
      type:
        params.verificationStatus === "UNDER_REVIEW"
          ? "REVIEW_STARTED"
          : "VERIFICATION_UPDATED",
      timestampIso: nowIso,
      actorType: "OFFICER",
      actorLabel: params.actor.fullName,
      title: eventTitleMap[params.verificationStatus],
      description:
        trimmedNote ??
        `${current.code} verification updated to ${params.verificationStatus.toLowerCase().replaceAll("_", " ")}.`,
      referenceId: current.code,
      isDemo: true,
    },
    ...state.events,
  ];

  return { ok: true, data: updated };
}

export function updateDemoPriority(params: {
  incidentId: string;
  priority: IncidentPriority;
  actor: AuthenticatedUser;
}): { ok: true; data: Incident } | { ok: false; error: string } {
  const current = findDemoIncident(params.incidentId);
  if (!current) return { ok: false, error: "Incident record not found." };

  const nowIso = new Date().toISOString();
  const updated: Incident = {
    ...current,
    priority: params.priority,
    updatedAtIso: nowIso,
  };
  replaceIncident(updated);

  state.events = [
    {
      id: createEventId(),
      incidentId: current.id,
      type: "PRIORITY_UPDATED",
      timestampIso: nowIso,
      actorType: "OFFICER",
      actorLabel: params.actor.fullName,
      title: `Priority set to ${params.priority}`,
      description: `Officer updated ${current.code} priority classification to ${params.priority}.`,
      referenceId: current.code,
      isDemo: true,
    },
    ...state.events,
  ];

  return { ok: true, data: updated };
}

export function updateDemoOperationalStatus(params: {
  incidentId: string;
  operationalStatus: OperationalStatus;
  resolutionNote?: string;
  actor: AuthenticatedUser;
}): { ok: true; data: Incident } | { ok: false; error: string } {
  const current = findDemoIncident(params.incidentId);
  if (!current) return { ok: false, error: "Incident record not found." };

  const validation = validateOperationalTransition(
    current,
    params.operationalStatus,
    params.resolutionNote,
  );
  if (!validation.valid) {
    return {
      ok: false,
      error: validation.reason ?? "Invalid operational transition.",
    };
  }

  const nowIso = new Date().toISOString();
  const trimmedResolution = params.resolutionNote?.trim() || undefined;

  // Release responder back to AVAILABLE when incident closes or moves back to awaiting assignment
  if (
    current.assignedResponderId &&
    (params.operationalStatus === "RESOLVED" ||
      params.operationalStatus === "AWAITING_ASSIGNMENT")
  ) {
    state.responders = state.responders.map((resp) =>
      resp.id === current.assignedResponderId
        ? {
            ...resp,
            availability: "AVAILABLE",
            currentIncidentId: undefined,
            currentIncidentCode: undefined,
          }
        : resp,
    );
  } else if (
    current.assignedResponderId &&
    params.operationalStatus === "RESPONDING"
  ) {
    state.responders = state.responders.map((resp) =>
      resp.id === current.assignedResponderId
        ? { ...resp, availability: "RESPONDING" }
        : resp,
    );
  }

  const updated: Incident = {
    ...current,
    operationalStatus: params.operationalStatus,
    assignedResponderId:
      params.operationalStatus === "AWAITING_ASSIGNMENT"
        ? undefined
        : current.assignedResponderId,
    activeAssignment:
      params.operationalStatus === "RESOLVED" && current.activeAssignment
        ? { ...current.activeAssignment, status: "COMPLETED" }
        : params.operationalStatus === "AWAITING_ASSIGNMENT"
          ? undefined
          : current.activeAssignment,
    resolutionNote: trimmedResolution ?? current.resolutionNote,
    updatedAtIso: nowIso,
  };

  replaceIncident(updated);
  syncLinkedSightingsFromIncident(
    updated,
    params.operationalStatus === "RESOLVED" ? trimmedResolution : undefined,
  );

  state.events = [
    {
      id: createEventId(),
      incidentId: current.id,
      type:
        params.operationalStatus === "RESOLVED"
          ? "INCIDENT_RESOLVED"
          : "STATUS_UPDATED",
      timestampIso: nowIso,
      actorType: "OFFICER",
      actorLabel: params.actor.fullName,
      title:
        params.operationalStatus === "RESOLVED"
          ? "Incident resolved"
          : `Operational status: ${params.operationalStatus.replaceAll("_", " ")}`,
      description:
        trimmedResolution ??
        `${current.code} transitioned to ${params.operationalStatus.toLowerCase().replaceAll("_", " ")}.`,
      referenceId: current.code,
      isDemo: true,
    },
    ...state.events,
  ];

  return { ok: true, data: updated };
}

export function assignDemoResponder(params: {
  incidentId: string;
  responderId: string;
  instructions: string;
  actor: AuthenticatedUser;
}): { ok: true; data: Incident } | { ok: false; error: string } {
  const current = findDemoIncident(params.incidentId);
  if (!current) return { ok: false, error: "Incident record not found." };

  const responder = state.responders.find((r) => r.id === params.responderId);
  if (!responder) return { ok: false, error: "Responder unit not found." };

  if (current.verificationStatus === "REJECTED") {
    return {
      ok: false,
      error: "Rejected incidents cannot be assigned to a field unit.",
    };
  }

  if (current.operationalStatus === "RESOLVED") {
    return {
      ok: false,
      error: "Reopen a resolved incident to monitoring before assigning a unit.",
    };
  }

  if (current.assignedResponderId === responder.id) {
    return {
      ok: false,
      error: `${responder.unitCode} is already assigned to ${current.code}.`,
    };
  }

  if (responder.availability !== "AVAILABLE") {
    return {
      ok: false,
      error: `${responder.unitCode} is currently ${responder.availability.toLowerCase().replaceAll("_", " ")}. Select an available unit.`,
    };
  }

  const trimmedInstructions = params.instructions.trim();
  if (trimmedInstructions.length < 4) {
    return {
      ok: false,
      error: "Provide concise dispatch instructions before confirming assignment.",
    };
  }

  const nowIso = new Date().toISOString();
  state.assignmentSequence += 1;

  // Release any previously assigned responder if officer is reassigning
  if (current.assignedResponderId) {
    state.responders = state.responders.map((r) =>
      r.id === current.assignedResponderId
        ? {
            ...r,
            availability: "AVAILABLE",
            currentIncidentId: undefined,
            currentIncidentCode: undefined,
          }
        : r,
    );
  }

  state.responders = state.responders.map((r) =>
    r.id === responder.id
      ? {
          ...r,
          availability: "ASSIGNED",
          currentIncidentId: current.id,
          currentIncidentCode: current.code,
        }
      : r,
  );

  const assignment = {
    id: `asg-${state.assignmentSequence}`,
    incidentId: current.id,
    responderId: responder.id,
    unitCode: responder.unitCode,
    responderName: responder.name,
    status: "ACTIVE" as const,
    instructions: trimmedInstructions,
    assignedAtIso: nowIso,
    assignedBy: params.actor.fullName,
    isDemo: true,
  };

  const updated: Incident = {
    ...current,
    assignedResponderId: responder.id,
    activeAssignment: assignment,
    operationalStatus: "ASSIGNED",
    updatedAtIso: nowIso,
  };

  replaceIncident(updated);

  state.events = [
    {
      id: createEventId(),
      incidentId: current.id,
      type: "RESPONDER_ASSIGNED",
      timestampIso: nowIso,
      actorType: "OFFICER",
      actorLabel: params.actor.fullName,
      title: `Responder unit ${responder.unitCode} assigned`,
      description: `${responder.name} assigned to ${current.code}. Instructions: ${trimmedInstructions}`,
      referenceId: `UNIT ${responder.unitCode}`,
      isDemo: true,
    },
    ...state.events,
  ];

  return { ok: true, data: updated };
}

export function updateDemoRelatedSighting(params: {
  incidentId: string;
  relatedSightingId: string;
  status: Exclude<RelatedSightingStatus, "SUGGESTED">;
  actor: AuthenticatedUser;
}): { ok: true; data: Incident } | { ok: false; error: string } {
  const current = findDemoIncident(params.incidentId);
  if (!current) return { ok: false, error: "Incident record not found." };

  const target = current.relatedSightings.find(
    (rel) => rel.id === params.relatedSightingId,
  );
  if (!target) {
    return { ok: false, error: "Related sighting entry not found." };
  }

  const nowIso = new Date().toISOString();
  const nextRelated = current.relatedSightings.map((rel) =>
    rel.id === params.relatedSightingId
      ? { ...rel, associationStatus: params.status }
      : rel,
  );

  const nextReportIds =
    params.status === "CONFIRMED" &&
    !current.associatedReportIds.includes(target.reportId)
      ? [...current.associatedReportIds, target.reportId]
      : params.status === "DISMISSED"
        ? current.associatedReportIds.filter((id) => id !== target.reportId)
        : current.associatedReportIds;

  const updated: Incident = {
    ...current,
    relatedSightings: nextRelated,
    associatedReportIds: nextReportIds,
    updatedAtIso: nowIso,
  };

  replaceIncident(updated);

  if (params.status === "CONFIRMED") {
    syncLinkedSightingsFromIncident(updated);
  } else if (params.status === "DISMISSED") {
    state.sightings = state.sightings.map((s) =>
      s.id === target.reportId && s.linkedIncidentId === current.id
        ? { ...s, linkedIncidentId: undefined }
        : s,
    );
  }

  state.events = [
    {
      id: createEventId(),
      incidentId: current.id,
      type: "RELATED_SIGHTING_UPDATED",
      timestampIso: nowIso,
      actorType: "OFFICER",
      actorLabel: params.actor.fullName,
      title:
        params.status === "CONFIRMED"
          ? `Related report ${target.reportId} associated`
          : `Related suggestion ${target.reportId} dismissed`,
      description:
        params.status === "CONFIRMED"
          ? `Officer confirmed association between ${target.reportId} and ${current.code}. Report ID remains distinct.`
          : `Officer dismissed suggested link to ${target.reportId}.`,
      referenceId: target.reportId,
      isDemo: true,
    },
    ...state.events,
  ];

  return { ok: true, data: updated };
}

export function requestDemoAssessment(params: {
  incidentId: string;
  actor: AuthenticatedUser;
}): { ok: true; data: Incident } | { ok: false; error: string } {
  const current = findDemoIncident(params.incidentId);
  if (!current) return { ok: false, error: "Incident record not found." };

  const primaryReport = state.sightings.find(
    (s) => s.id === current.primaryReportId,
  );
  const nowIso = new Date().toISOString();

  const updated: Incident = {
    ...current,
    updatedAtIso: nowIso,
    evidenceAssessment: {
      status: "COMPLETED",
      summary: `Sample AI preview: Reviewed ${primaryReport?.hasPhotoEvidence ? "submitted photograph" : "text description"} for ${current.generalLocation}. Visual/contextual clues warrant human verification.`,
      possibleSpecies: primaryReport?.hasPhotoEvidence
        ? "Possible Asian elephant (Elephas maximus) cue — sample preview"
        : undefined,
      estimatedCountLabel:
        current.elephantCount === "UNKNOWN"
          ? "Count cannot be verified from available cues"
          : `Consistent with reported group (${current.elephantCount.replaceAll("_", " ")})`,
      evidenceQuality: primaryReport?.hasPhotoEvidence ? "PARTIAL" : "LIMITED",
      contextualObservations: [
        `Reported locality: ${current.generalLocation} (${current.districtOrArea}).`,
        primaryReport?.description
          ? `Citizen context: "${primaryReport.description}"`
          : "No written situational description accompanied this entry.",
      ],
      limitations: [
        "Demonstration assessment simulation — not produced by live Gemini inference.",
      ],
      uncertainties: [
        "Human officer verification is required before dispatching community alerts.",
      ],
      suggestedVerificationSteps: [
        "Contact nearby forest beat or assign field unit if corroboration is needed.",
      ],
      assessedAtIso: nowIso,
      isDemo: true,
    },
  };

  replaceIncident(updated);

  state.events = [
    {
      id: createEventId(),
      incidentId: current.id,
      type: "ASSESSMENT_UPDATED",
      timestampIso: nowIso,
      actorType: "AI_ASSISTANT",
      actorLabel: "Demo assessment preview",
      title: "Sample evidence assessment generated",
      description: `Officer ${params.actor.fullName} previewed sample AI assessment for ${current.code}.`,
      referenceId: current.code,
      isDemo: true,
    },
    ...state.events,
  ];

  return { ok: true, data: updated };
}

export function createDemoOfficerIncident(params: {
  draft: LogIncidentDraft;
  actor: AuthenticatedUser;
}): Incident {
  state.incidentSequence += 1;
  const nowIso = new Date().toISOString();
  const code = `INC-${state.incidentSequence}`;
  const id = code.toLowerCase();

  const verificationStatus: OfficerVerificationStatus = params.draft
    .verifyAtCreation
    ? "VERIFIED"
    : "PENDING_REVIEW";

  const newIncident: Incident = {
    id,
    code,
    title: params.draft.title.trim(),
    generalLocation: params.draft.localityName.trim(),
    districtOrArea: params.draft.districtOrBlock.trim() || "Division Alpha",
    observedAtIso: params.draft.observedAtIso,
    reportedAtIso: nowIso,
    updatedAtIso: nowIso,
    priority: params.draft.initialPriority,
    verificationStatus,
    operationalStatus: "AWAITING_ASSIGNMENT",
    sourceType: "OFFICER_LOG",
    elephantCount: params.draft.elephantCount,
    movementDirection: params.draft.movementDirection,
    summary: params.draft.description.trim(),
    associatedReportIds: [],
    evidenceAssessment: {
      status: "NOT_REQUESTED",
      contextualObservations: [],
      limitations: ["Officer-logged incident does not include AI pre-screening."],
      uncertainties: [],
      suggestedVerificationSteps: [],
      isDemo: true,
    },
    relatedSightings: [],
    settlementExposures: [],
    verificationNote: params.draft.verifyAtCreation
      ? `Verified at creation by ${params.actor.fullName}.`
      : undefined,
    officerPhotoPreviewUrl: params.draft.photoPreviewUrl,
    officerPhotoFileName: params.draft.photoFileName,
    isDemo: true,
  };

  state.incidents = [newIncident, ...state.incidents];
  state.events = [
    {
      id: createEventId(),
      incidentId: id,
      type: "INCIDENT_LOGGED",
      timestampIso: nowIso,
      actorType: "OFFICER",
      actorLabel: params.actor.fullName,
      title: "Incident logged by officer",
      description: `${code}: ${newIncident.title} (${newIncident.generalLocation}). Verification: ${verificationStatus.toLowerCase().replaceAll("_", " ")}.`,
      referenceId: code,
      isDemo: true,
    },
    ...state.events,
  ];

  return newIncident;
}
