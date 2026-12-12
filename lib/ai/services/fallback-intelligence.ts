import crypto from "node:crypto";
import type { PatrolCandidateScore } from "@/src/contracts/ai.contract";
import {
  FOREST_COMMANDER_PROMPT_VERSION,
  type ForestCommanderPlanRecord,
} from "../schemas/forest-commander.schemas";
import type {
  IncidentSummarizationInput,
  IncidentSummaryResult,
  SituationBriefingInput,
  SituationBriefingResult,
} from "../schemas/intelligence.schemas";
import type { AIErrorDetail } from "../types";

const FALLBACK_ELIGIBLE_CODES = new Set([
  "GEMINI_NOT_CONFIGURED",
  "INVALID_API_KEY",
  "TIMEOUT",
  "RATE_LIMITED",
  "QUOTA_EXCEEDED",
  "MODEL_UNAVAILABLE",
  "UPSTREAM_ERROR",
  "MALFORMED_RESPONSE",
]);

export function isFallbackEligibleError(error?: AIErrorDetail | null): boolean {
  if (!error) return false;
  return FALLBACK_ELIGIBLE_CODES.has(error.code);
}

export function buildFallbackBriefing(
  input: SituationBriefingInput,
  reason: string,
): SituationBriefingResult {
  const highCount = input.activeIncidents.filter(
    (i) => i.riskLevel === "CRITICAL" || i.riskLevel === "HIGH",
  ).length;
  const criticalCount = input.activeIncidents.filter(
    (i) => i.riskLevel === "CRITICAL",
  ).length;

  const overallThreatLevel =
    criticalCount > 0
      ? "CRITICAL"
      : highCount > 0 || input.activeObstructionsCount > 0
        ? "HIGH"
        : input.activeIncidents.length > 0
          ? "MEDIUM"
          : "LOW";

  const hotspotSummaries = input.activeIncidents.slice(0, 5).map((inc) => ({
    areaName: inc.title,
    incidentIds: [inc.incidentId],
    riskLevel:
      inc.riskLevel === "CRITICAL"
        ? ("CRITICAL" as const)
        : inc.riskLevel === "HIGH"
          ? ("HIGH" as const)
          : inc.riskLevel === "LOW"
            ? ("LOW" as const)
            : ("MEDIUM" as const),
    summary: `Status: ${inc.status}. Description: ${(inc.description ?? inc.title).slice(0, 140)}`,
  }));

  const pendingHumanDecisions: string[] = [];
  if (input.pendingReportsCount > 0) {
    pendingHumanDecisions.push(
      `Verify ${input.pendingReportsCount} pending citizen sighting report(s).`,
    );
  }
  if (input.activeObstructionsCount > 0) {
    pendingHumanDecisions.push(
      `Review ${input.activeObstructionsCount} active road obstruction(s) and approve patrol replanning.`,
    );
  }
  if (pendingHumanDecisions.length === 0) {
    pendingHumanDecisions.push(
      "Monitor active incidents and maintain patrol readiness across division buffers.",
    );
  }

  return {
    briefingTitle: `${input.divisionId} Shift Briefing (Deterministic Fallback)`,
    divisionId: input.divisionId,
    overallThreatLevel,
    executiveBrief: `Fallback summary (${reason}): ${input.activeIncidents.length} active incident(s), ${input.pendingReportsCount} pending citizen report(s), ${input.availablePatrolCount} available patrol unit(s), ${input.busyPatrolCount} engaged unit(s), and ${input.activeObstructionsCount} road obstruction(s).`,
    hotspotSummaries,
    patrolReadinessNotes: `${input.availablePatrolCount} patrol unit(s) available for officer dispatch; ${input.busyPatrolCount} currently assigned/en-route.`,
    pendingHumanDecisions,
    publicAdvisoryDrafts:
      input.activeIncidents.length > 0
        ? [
            {
              draftId: `draft-${crypto.randomUUID()}`,
              targetVillageIds: [input.divisionId],
              severity: overallThreatLevel,
              headline: `Safety Advisory — ${input.divisionId}`,
              messageBody:
                "Elephant movement has been logged in monitored sectors. Avoid forest fringe paths after dusk, keep livestock secured, and await verified officer updates.",
              safetyInstructions: [
                "Stay indoors after dusk and avoid forest edge roads.",
                "Never approach, chase, or illuminate elephants.",
              ],
              requiresOfficerApproval: true,
            },
          ]
        : [],
    requiresOfficerApproval: true,
    advisoryOnly: true,
  };
}

export function buildFallbackCommanderPlan(params: {
  incidentId: string;
  incidentTitle: string;
  incidentDescription: string;
  divisionId: string;
  priority: "low" | "medium" | "high" | "critical";
  verified: boolean;
  triggerEventId: string;
  triggerReason: string;
  candidates: PatrolCandidateScore[];
  existingPlansCount: number;
  obstructions: Array<{ id: string; description: string; severity: string }>;
  reason: string;
}): ForestCommanderPlanRecord {
  const now = new Date().toISOString();
  const eligible = params.candidates.filter((c) => c.eligible);
  const top = eligible[0] ?? params.candidates[0];

  return {
    planId: `plan-${crypto.randomUUID()}`,
    incidentId: params.incidentId,
    divisionId: params.divisionId,
    planVersion: params.existingPlansCount + 1,
    triggerEventId: params.triggerEventId,
    triggerReason: params.triggerReason,
    modelName: "deterministic-fallback",
    promptVersion: `${FOREST_COMMANDER_PROMPT_VERSION}-fallback`,
    approvalStatus: "PENDING_REVIEW",
    situationSummary: `Deterministic fallback plan (${params.reason}) triggered by ${params.triggerReason} for "${params.incidentTitle}". ${eligible.length} eligible patrol candidate(s) evaluated${params.obstructions.length > 0 ? ` alongside ${params.obstructions.length} active road obstruction(s)` : ""}.`,
    priority: params.priority,
    confirmedFacts: [
      `Incident record "${params.incidentTitle}" is tracked in backend (${params.verified ? "verified" : "unverified"}).`,
      `${params.candidates.length} patrol team(s) scored deterministically.`,
      ...(params.obstructions.length > 0
        ? params.obstructions.map(
            (o) => `Active road obstruction (${o.severity}): ${o.description}`,
          )
        : []),
    ],
    uncertainties: [
      `Gemini model unavailable (${params.reason}); generated via deterministic routing/scoring fallback.`,
      ...(top?.isStraightLineApprox
        ? ["Patrol travel ETA uses straight-line approximation without external road routing."]
        : []),
    ],
    affectedSettlements: [],
    recommendedTeams: top
      ? [
          {
            teamId: top.responderId,
            teamName: top.teamName,
            reason: top.reasons.join("; "),
            routeSummary: top.distanceLabel,
            estimatedEtaMinutes: top.estimatedTravelMinutes,
            isStraightLineApprox: top.isStraightLineApprox,
            suitabilityScore: top.suitabilityScore,
            supportingData: top.reasons,
          },
        ]
      : [],
    alternativeTeams: eligible.slice(1, 3).map((c) => ({
      teamId: c.responderId,
      teamName: c.teamName,
      reason: c.reasons.join("; "),
      estimatedEtaMinutes: c.estimatedTravelMinutes,
      suitabilityScore: c.suitabilityScore,
    })),
    alternativeActions: [
      "Keep village watch units on standby along adjacent forest buffer tracks.",
      "Re-evaluate patrol routing if new road obstruction or GPS staleness signals arrive.",
    ],
    resourceConstraints:
      eligible.length === 0
        ? ["No currently AVAILABLE patrol units found; request division reinforcement or reassign pending unit."]
        : [],
    outstandingDecisions: [
      "Forest Officer must explicitly approve, modify, or reject this fallback plan before dispatch or alert publication.",
    ],
    unresolvedConcerns:
      params.obstructions.length > 0
        ? ["Active road obstruction may delay primary approach route."]
        : [],
    suggestedOfficerActions: [
      top
        ? `Review & approve dispatch of ${top.teamName} (~${top.estimatedTravelMinutes} min)`
        : "Review responder roster availability",
      "Verify and publish Odia/English community advisory if settlement proximity is high",
    ],
    communityAlertDraft: {
      language: "or-en",
      headline: `Elephant Activity Advisory — ${params.incidentTitle}`,
      message:
        "ଜଙ୍ଗଲ ବିଭାଗ ପକ୍ଷରୁ ସତର୍କ ସୂଚନା: ଅଞ୍ଚଳରେ ହାତୀ ଗତିବିଧି ଦେଖାଯାଇଛି। ଦୟାକରି ସନ୍ଧ୍ୟା ପରେ ଜଙ୍ଗଲ ରାସ୍ତା ଏଡ଼ାନ୍ତୁ। (Advisory: Elephant activity reported; avoid forest edge paths after dusk.)",
      englishMessage:
        "Forest Department Advisory: Elephant activity has been reported in nearby monitored sectors. Stay indoors after dusk, secure livestock, and never approach elephants.",
      safetyInstructions: [
        "Stay away from forest boundaries after dusk.",
        "Do not approach, chase, or flash bright lights toward elephants.",
        "Keep village approach roads clear for forest response teams.",
      ],
      targetVillageIds: [params.divisionId],
      requiresOfficerApproval: true,
    },
    requiresOfficerApproval: true,
    deterministicCandidates: params.candidates,
    toolCallsUsed: 0,
    toolAuditTrail: [],
    advisoryOnly: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildFallbackIncidentSummary(
  input: IncidentSummarizationInput,
  reason: string,
): IncidentSummaryResult {
  const counts = input.reports
    .map((r) => r.elephantCount)
    .filter((c): c is number => typeof c === "number" && Number.isFinite(c));
  const minReported = counts.length > 0 ? Math.min(...counts) : null;
  const maxReported = counts.length > 0 ? Math.max(...counts) : null;

  return {
    summaryId: `sum-${crypto.randomUUID()}`,
    incidentId: input.incidentId,
    version: 1,
    triggerReason: input.triggerReason,
    modelName: "deterministic-fallback",
    promptVersion: "fallback-v1",
    generatedAt: new Date().toISOString(),
    shortSummary: `Fallback summary (${reason}): ${input.title} (${input.status}, risk ${input.riskLevel}). ${input.reports.length} linked citizen report(s), ${input.assignments.length} assignment(s).`,
    shortSummaryOdia: `ବିଭାଗୀୟ ସାରାଂଶ: ${input.title} (${input.status})। ${input.reports.length}ଟି ନାଗରିକ ରିପୋର୍ଟ ଓ ${input.assignments.length}ଟି ଦଳ ନିୟୋଜନ ରେକର୍ଡ ଅଛି।`,
    detailedSummary: `Deterministic fallback incident summary generated because Gemini was unavailable (${reason}). Incident "${input.title}" is currently ${input.status} with risk tier ${input.riskLevel}. Linked evidence: ${input.reports.length} citizen report(s), ${input.imageAnalyses.length} image analysis record(s), and ${input.assignments.length} responder assignment(s).`,
    detailedSummaryOdia: `ଜେମିନି ଏଆଇ ଅନୁପଲବ୍ଧ ଥିବାରୁ (${reason}) ଡାଟାବେସ୍ ତଥ୍ୟ ଆଧାରରେ ଏହି ସାରାଂଶ ପ୍ରସ୍ତୁତ କରାଯାଇଛି। ଘଟଣା "${input.title}" ବର୍ତ୍ତମାନ ${input.status} ଅବସ୍ଥାରେ ଅଛି।`,
    confirmedFacts: input.verified
      ? [
          {
            statement: `Incident verified (${input.status}, risk ${input.riskLevel})`,
            source: input.verifiedByName ?? "Forest Officer",
            timestamp: input.verifiedAt ?? null,
          },
        ]
      : [],
    reportedClaims: input.reports.map((r) => ({
      statement: r.description,
      source: r.sourceType ?? "CITIZEN_REPORT",
      timestamp: r.observedAt,
    })),
    uncertainties: [`Gemini model unavailable (${reason}); deterministic summary used.`],
    contradictions: [],
    missingInformation: input.verified
      ? []
      : ["Pending formal officer verification of reported evidence."],
    relatedReportCount: input.reports.length,
    elephantCountSummary: {
      minReported,
      maxReported,
      verifiedCount: input.elephantCountVerified ?? null,
      explanation:
        counts.length > 0
          ? `Reported counts range from ${minReported} to ${maxReported} across ${counts.length} report(s) without double-counting.`
          : "No numeric elephant count estimates reported yet.",
    },
    nearbySettlementsSummary:
      input.nearbySettlements.length > 0
        ? input.nearbySettlements.map((s) => s.name).join(", ")
        : input.village
          ? `Reported locality: ${input.village}`
          : "No nearby settlement metadata linked yet.",
    responderAssignmentSummary:
      input.assignments.length > 0
        ? input.assignments
            .map((a) => `${a.responderName} (${a.status})`)
            .join(", ")
        : "No responder assignments created yet.",
    chronologicalTimeline: input.historicalEvents.map((e) => ({
      timestamp: e.timestamp,
      event: e.event,
      category: e.category,
      verified: e.verified,
    })),
    operationalStatus: input.status,
    recommendedOfficerAttention: [
      input.verified
        ? "Monitor assigned patrol team progress and buffer advisories."
        : "Review and verify linked sighting report details.",
    ],
    confidence: 0.6,
    advisoryOnly: true,
  };
}
