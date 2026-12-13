import crypto from "node:crypto";
import type { OperationalDataPort } from "@/lib/commander";
import type {
  AiCommanderSpatialContract,
  PatrolCandidateScore,
} from "@/src/contracts/ai.contract";
import {
  NoopEvidenceAnalysisNotifier,
  type EvidenceAnalysisNotifier,
} from "../evidence/analysis-notifier";
import { AIServiceError } from "../errors";
import {
  InMemoryForestCommanderStore,
  type ForestCommanderStorePort,
} from "../ports/ai-store.port";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
} from "../response";
import {
  CommanderOfficerDecisionInputSchema,
  EvaluateCommanderPlanInputSchema,
  FOREST_COMMANDER_PROMPT_VERSION,
  ForestCommanderModelOutputSchema,
  type CommanderAuditLogRecord,
  type CommanderOfficerDecisionInput,
  type CommanderPlanOfficerDecision,
  type EvaluateCommanderPlanInput,
  type ForestCommanderModelOutput,
  type ForestCommanderPlanRecord,
} from "../schemas/forest-commander.schemas";
import type { ToolCallerContext } from "../tools/controlled-tool-registry";
import type { AIResponse } from "../types";
import type { ControlledToolExecutorService } from "./controlled-tool-executor.service";
import type { IncidentSummarizationService } from "./incident-summarization.service";

const FOREST_COMMANDER_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL AI Forest Intelligence Commander — an event-driven, tool-using operational intelligence engine assisting Forest Officers in Odisha.

YOU ARE NOT A CHATBOT. Produce structured, explainable operational response recommendations grounded strictly in backend tools and deterministic scoring.

CAPABILITIES & WORKFLOW:
1. Use the approved read-only tools (get_incident_details, get_related_sightings, get_active_incidents, get_nearby_villages, get_available_teams, get_team_locations, get_route_information, get_route_obstructions, calculate_exposure, get_incident_timeline, get_previous_ai_plans, get_division_operational_status) ONLY when needed for data not already in the prompt.
2. Keep tool usage lean: batch any needed tool calls into 1-3 parallel rounds (never 1 tool at a time for 5+ rounds) and do not repeat tools you already called.
3. NEVER invent distances, ETAs, route availability, team eligibility, or coordinates. Rely strictly on deterministic backend candidate scores and routing/spatial outputs.
4. Distinguish confirmed facts (verified officer records) from unverified citizen/AI observations and surface unresolved concerns, resource constraints, and outstanding officer decisions.
5. Recommend primary patrol team(s) and alternative teams ONLY from real backend teams, citing supportingData.
6. Draft a community safety alert (preferring Odia "or" or bilingual "or-en") with requiresOfficerApproval: true.

NON-NEGOTIABLE SAFETY RULES:
- NEVER automatically deploy a team or publish a public alert.
- NEVER instruct citizens to approach, chase, surround, or confront elephants (or use firecrackers).
- NEVER treat AI predictions or unverified sightings as verified facts.
- ALWAYS set requiresOfficerApproval: true.
- Output strictly valid JSON matching ForestCommanderModelOutputSchema.`;

const UNSAFE_CITIZEN_ALERT_PATTERNS = [
  /\b(approach|confront|chase|surround|attack)\s+(the\s+)?elephants?\b/i,
  /\bthrow\s+(firecrackers|stones|flares)\b/i,
];

function validateCommunityAlertSafety(message: string, instructions: string[]): void {
  const combined = [message, ...instructions].join("\n");
  for (const pattern of UNSAFE_CITIZEN_ALERT_PATTERNS) {
    if (pattern.test(combined)) {
      throw new AIServiceError({
        code: "SAFETY_BLOCKED",
        message:
          "Generated community alert violated safety rules (must never instruct citizens to approach or confront elephants).",
        retryable: false,
        statusCode: 422,
      });
    }
  }
}

export interface ForestCommanderServiceDeps {
  toolExecutor: ControlledToolExecutorService;
  operationalData: OperationalDataPort;
  spatialContract?: AiCommanderSpatialContract;
  incidentSummarization?: IncidentSummarizationService;
  store?: ForestCommanderStorePort;
  notifier?: EvidenceAnalysisNotifier;
}

export interface ForestCommanderSituationSnapshot {
  divisionId: string;
  activeIncidentsCount: number;
  activeIncidents: unknown[];
  availableTeamsCount: number;
  activeObstructionsCount: number;
  activeRecommendations: ForestCommanderPlanRecord[];
  latestIncidentSummary: unknown | null;
}

/**
 * Flagship AI Module: AI Forest Intelligence Commander
 * Event-driven, tool-using operational intelligence agent combining deterministic suitability/routing
 * scoring with controlled Gemini function calling, human approval workflows, Socket.IO plan broadcasts,
 * and full decision/prompt audit logging.
 */
export class ForestCommanderService {
  readonly store: ForestCommanderStorePort;
  private readonly notifier: EvidenceAnalysisNotifier;

  constructor(private readonly deps: ForestCommanderServiceDeps) {
    this.store = deps.store ?? new InMemoryForestCommanderStore();
    this.notifier = deps.notifier ?? new NoopEvidenceAnalysisNotifier();
  }

  private async computeDeterministicCandidates(
    incidentId: string,
    divisionId: string,
  ): Promise<PatrolCandidateScore[]> {
    if (this.deps.spatialContract) {
      const candidates = await this.deps.spatialContract
        .recommendPatrolCandidates({ incidentId })
        .catch(() => []);
      if (candidates.length > 0) return candidates;
    }

    // Deterministic fallback from OperationalDataPort when spatialContract isn't wired
    const [incident, teams, locations] = await Promise.all([
      this.deps.operationalData.incidents.getIncidentById(incidentId),
      this.deps.operationalData.patrols.listPatrolTeams(),
      this.deps.operationalData.patrols.getAuthorizedTeamLocations({}),
    ]);

    if (!incident) return [];
    const locMap = new Map(locations.map((l) => [l.teamId, l]));
    const toRad = (d: number) => (d * Math.PI) / 180;

    return teams
      .map((team): PatrolCandidateScore => {
        const loc = locMap.get(team.teamId);
        let distanceMeters = 10_000;
        if (loc) {
          const dLat = toRad(loc.location.lat - incident.location.lat);
          const dLng = toRad(loc.location.lng - incident.location.lng);
          const h =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(incident.location.lat)) *
              Math.cos(toRad(loc.location.lat)) *
              Math.sin(dLng / 2) ** 2;
          distanceMeters = Math.round(
            2 * 6_371_000 * Math.asin(Math.sqrt(h)),
          );
        }
        const eligible = team.status === "AVAILABLE";
        const eta = Math.max(2, Math.round((distanceMeters / 1000 / 35) * 60));
        const score = eligible
          ? Math.max(10, Math.min(100, Math.round(100 - distanceMeters / 250)))
          : 0;

        return {
          responderId: team.teamId,
          teamName: team.callSign,
          divisionId,
          status:
            team.status === "AVAILABLE"
              ? "available"
              : team.status === "EN_ROUTE"
                ? "dispatched"
                : team.status === "ON_SCENE"
                  ? "on_scene"
                  : team.status === "OFF_DUTY"
                    ? "offline"
                    : "unavailable",
          eligible,
          ...(!eligible ? { disqualificationReason: `Team status is ${team.status}` } : {}),
          suitabilityScore: score,
          distanceMeters,
          estimatedTravelMinutes: eta,
          isStraightLineApprox: true,
          distanceLabel: `~${(distanceMeters / 1000).toFixed(1)} km (straight-line approx)`,
          routeFeasible: true,
          obstructedByIds: [],
          activeAssignmentCount: team.assignedIncidentId ? 1 : 0,
          maxWorkload: 2,
          reasons: [
            eligible ? "Available patrol unit" : `Unavailable (${team.status})`,
            `Straight-line approx ${(distanceMeters / 1000).toFixed(1)}km (~${eta} min)`,
          ],
        };
      })
      .sort((a, b) => b.suitabilityScore - a.suitabilityScore);
  }

  /**
   * Generates (or regenerates) an explainable operational recommendation plan for an incident.
   */
  async evaluateSituation(
    rawInput: EvaluateCommanderPlanInput,
    caller: ToolCallerContext,
  ): Promise<AIResponse<ForestCommanderPlanRecord>> {
    const startedAt = Date.now();
    const requestId = caller.requestId ?? generateAIRequestId("fcmd");

    const parsed = EvaluateCommanderPlanInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return createAIErrorResponse<ForestCommanderPlanRecord>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid Forest Commander evaluation input.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: "forest-commander",
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const input = parsed.data;
    const triggerEventId = input.eventId ?? `evt-${crypto.randomUUID()}`;

    const [
      deterministicCandidates,
      latestSummary,
      existingPlans,
      incidentDetails,
      activeObstructions,
    ] = await Promise.all([
      this.computeDeterministicCandidates(input.incidentId, input.divisionId),
      this.deps.incidentSummarization
        ? this.deps.incidentSummarization.getLatestSummary(input.incidentId)
        : Promise.resolve(null),
      this.store.listPlansByIncident(input.incidentId),
      this.deps.operationalData.incidents
        .getIncidentById(input.incidentId)
        .catch(() => null),
      this.deps.operationalData.routes
        .listActiveObstructions()
        .catch(() => []),
    ]);

    const taskPrompt = JSON.stringify(
      {
        incidentId: input.incidentId,
        divisionId: input.divisionId,
        triggerEventId,
        triggerReason: input.triggerReason,
        officerGuidance: input.officerGuidance ?? null,
        incidentDetails,
        activeObstructions: activeObstructions.slice(0, 10),
        deterministicPatrolCandidates: deterministicCandidates,
        latestIncidentSummary: latestSummary,
        previousPlanCount: existingPlans.length,
        instructions: [
          "Key incidentDetails, activeObstructions, deterministicPatrolCandidates, and latestIncidentSummary are pre-loaded above.",
          "Only call read-only tools for missing context (for example get_nearby_villages or get_related_sightings), and batch them into 1-2 rounds before returning the final JSON.",
          "Select recommendedTeams ONLY from deterministicPatrolCandidates or verified backend teams—do NOT invent team IDs, distances, or ETAs.",
          "Include an Odia or bilingual communityAlertDraft that never tells citizens to approach or confront elephants.",
        ],
      },
      null,
      2,
    );

    const execRes =
      await this.deps.toolExecutor.executeTaskWithTools<ForestCommanderModelOutput>({
        taskPrompt,
        systemInstruction: FOREST_COMMANDER_SYSTEM_INSTRUCTION,
        caller: { ...caller, divisionId: input.divisionId, requestId },
        responseSchema: ForestCommanderModelOutputSchema,
        maxToolRounds: 10,
        maxToolCalls: 20,
      });

    if (!execRes.success || !execRes.data) {
      return createAIErrorResponse<ForestCommanderPlanRecord>({
        error: execRes.error ?? {
          code: "UPSTREAM_ERROR",
          message: "Forest Commander evaluation failed.",
          retryable: false,
        },
        model: execRes.model,
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const modelOut = execRes.data.output;

    // Post-validation safety & anti-hallucination checks
    try {
      validateCommunityAlertSafety(
        modelOut.communityAlertDraft.message,
        modelOut.communityAlertDraft.safetyInstructions,
      );
    } catch (err) {
      const safetyErr =
        err instanceof AIServiceError
          ? err.toDetail()
          : {
              code: "SAFETY_BLOCKED" as const,
              message: "Unsafe alert content blocked.",
              retryable: false,
            };
      return createAIErrorResponse<ForestCommanderPlanRecord>({
        error: safetyErr,
        model: execRes.model,
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    // Ground recommendedTeams against real deterministic candidates when available
    const candidateMap = new Map(
      deterministicCandidates.map((c) => [c.responderId, c]),
    );
    const groundedRecommendedTeams = modelOut.recommendedTeams
      .filter((t) => candidateMap.size === 0 || candidateMap.has(t.teamId))
      .map((t) => {
        const real = candidateMap.get(t.teamId);
        return real
          ? {
              ...t,
              teamName: real.teamName,
              suitabilityScore: real.suitabilityScore,
              estimatedEtaMinutes: real.estimatedTravelMinutes,
              isStraightLineApprox: real.isStraightLineApprox,
            }
          : t;
      });

    if (
      modelOut.recommendedTeams.length > 0 &&
      groundedRecommendedTeams.length === 0 &&
      candidateMap.size > 0
    ) {
      return createAIErrorResponse<ForestCommanderPlanRecord>({
        error: new AIServiceError({
          code: "MALFORMED_RESPONSE",
          message:
            "AI Commander referenced unknown/fabricated team IDs not present in backend candidates.",
          retryable: false,
        }).toDetail(),
        model: execRes.model,
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const planVersion = existingPlans.length + 1;
    const now = new Date().toISOString();
    const planId = `plan-${crypto.randomUUID()}`;

    // Mark previous PENDING_REVIEW plans as SUPERSEDED
    for (const prev of existingPlans) {
      if (prev.approvalStatus === "PENDING_REVIEW") {
        await this.store.updatePlanStatus({
          planId: prev.planId,
          approvalStatus: "SUPERSEDED",
          supersededByPlanId: planId,
          updatedAt: now,
        });
      }
    }

    const planRecord: ForestCommanderPlanRecord = {
      ...modelOut,
      recommendedTeams: groundedRecommendedTeams,
      requiresOfficerApproval: true,
      planId,
      incidentId: input.incidentId,
      divisionId: input.divisionId,
      planVersion,
      triggerEventId,
      triggerReason: input.triggerReason,
      modelName: execRes.model,
      promptVersion: FOREST_COMMANDER_PROMPT_VERSION,
      approvalStatus: "PENDING_REVIEW",
      deterministicCandidates,
      toolCallsUsed: execRes.data.toolCallsExecuted,
      toolAuditTrail: execRes.data.toolAuditTrail,
      advisoryOnly: true,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.savePlan(planRecord);

    const auditEntry: CommanderAuditLogRecord = {
      auditId: `caud-${crypto.randomUUID()}`,
      planId,
      incidentId: input.incidentId,
      divisionId: input.divisionId,
      triggerEventId,
      modelName: execRes.model,
      promptVersion: FOREST_COMMANDER_PROMPT_VERSION,
      approvalStatus: "PENDING_REVIEW",
      toolCallsUsed: execRes.data.toolCallsExecuted,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.saveCommanderAudit(auditEntry);

    // Publish Socket.IO event through established RealtimeEventBroadcaster interface
    const eventName =
      planVersion === 1 ? "ai:plan:generated" : "ai:plan:revised";
    await this.notifier
      .notifyCommanderPlanEvent?.(eventName, {
        eventId: `aiplan-${crypto.randomUUID()}`,
        timestamp: now,
        planId,
        incidentId: input.incidentId,
        divisionId: input.divisionId,
        requiresOfficerApproval: true,
        triggerReason: input.triggerReason,
        recommendedCandidates: deterministicCandidates.slice(0, 5).map((c) => ({
          responderId: c.responderId,
          teamName: c.teamName,
          suitabilityScore: c.suitabilityScore,
          distanceMeters: c.distanceMeters,
          estimatedTravelMinutes: c.estimatedTravelMinutes,
          isStraightLineApprox: c.isStraightLineApprox,
          reasons: c.reasons,
        })),
      })
      .catch(() => {});

    return createAISuccessResponse({
      data: planRecord,
      model: execRes.model,
      processingTime: Date.now() - startedAt,
      requestId,
      status: "REQUIRES_REVIEW",
    });
  }

  /**
   * Officer decision workflow: APPROVE, REJECT, or MODIFY (team selection / alert draft).
   * Decisions are persisted separately from AI recommendation records.
   */
  async recordOfficerDecision(params: {
    planId: string;
    rawDecision: CommanderOfficerDecisionInput;
    officerId: string;
  }): Promise<
    AIResponse<{
      plan: ForestCommanderPlanRecord;
      decision: CommanderPlanOfficerDecision;
      revisedPlan?: ForestCommanderPlanRecord;
    }>
  > {
    const startedAt = Date.now();
    const requestId = generateAIRequestId("cdec");

    const parsed = CommanderOfficerDecisionInputSchema.safeParse(
      params.rawDecision,
    );
    if (!parsed.success) {
      return createAIErrorResponse({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid officer decision payload.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: "officer-decision",
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const plan = await this.store.getPlanById(params.planId);
    if (!plan) {
      return createAIErrorResponse({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: `Commander plan "${params.planId}" was not found.`,
          retryable: false,
          statusCode: 404,
        }).toDetail(),
        model: "officer-decision",
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const input = parsed.data;
    if (input.decision === "MODIFIED" && input.editedAlertDraft) {
      try {
        validateCommunityAlertSafety(
          input.editedAlertDraft.message,
          input.editedAlertDraft.safetyInstructions,
        );
      } catch (err) {
        return createAIErrorResponse({
          error: (err as AIServiceError).toDetail(),
          model: "officer-decision",
          processingTime: Date.now() - startedAt,
          requestId,
        });
      }
    }

    const now = new Date().toISOString();
    const decisionRecord: CommanderPlanOfficerDecision = {
      decisionId: `odec-${crypto.randomUUID()}`,
      planId: plan.planId,
      incidentId: plan.incidentId,
      divisionId: plan.divisionId,
      officerId: params.officerId,
      decision: input.decision,
      ...(input.decision === "MODIFIED"
        ? {
            selectedTeamIds: input.selectedTeamIds,
            editedAlertDraft: input.editedAlertDraft,
          }
        : {}),
      ...(input.decision === "REJECTED"
        ? { rejectionReason: input.rejectionReason }
        : {}),
      notes: input.notes,
      decidedAt: now,
    };

    // Save officer decision in its own separate store collection
    await this.store.saveOfficerDecision(decisionRecord);

    let revisedPlan: ForestCommanderPlanRecord | undefined;
    let updatedPlan: ForestCommanderPlanRecord | null;

    if (input.decision === "MODIFIED") {
      const existingHistory = await this.store.listPlansByIncident(plan.incidentId);
      const nextVersion = existingHistory.length + 1;
      const newPlanId = `plan-${crypto.randomUUID()}`;

      updatedPlan = await this.store.updatePlanStatus({
        planId: plan.planId,
        approvalStatus: "SUPERSEDED",
        supersededByPlanId: newPlanId,
        updatedAt: now,
      });

      const candidateMap = new Map(
        plan.deterministicCandidates.map((c) => [c.responderId, c]),
      );

      const nextTeams = input.selectedTeamIds
        ? input.selectedTeamIds.map((teamId) => {
            const cand = candidateMap.get(teamId);
            return {
              teamId,
              teamName: cand?.teamName,
              reason: `Officer-selected override (${input.notes})`,
              estimatedEtaMinutes: cand?.estimatedTravelMinutes,
              isStraightLineApprox: cand?.isStraightLineApprox,
              suitabilityScore: cand?.suitabilityScore,
              supportingData: cand?.reasons ?? ["Officer team selection"],
            };
          })
        : plan.recommendedTeams;

      revisedPlan = {
        ...structuredClone(plan),
        planId: newPlanId,
        planVersion: nextVersion,
        recommendedTeams: nextTeams,
        communityAlertDraft: input.editedAlertDraft ?? plan.communityAlertDraft,
        approvalStatus: "APPROVED",
        supersededByPlanId: undefined,
        updatedAt: now,
      };

      await this.store.savePlan(revisedPlan);

      await this.notifier
        .notifyCommanderPlanEvent?.("ai:plan:revised", {
          eventId: `aiplan-${crypto.randomUUID()}`,
          timestamp: now,
          planId: revisedPlan.planId,
          incidentId: revisedPlan.incidentId,
          divisionId: revisedPlan.divisionId,
          requiresOfficerApproval: true,
          triggerReason: "OFFICER_MODIFIED",
          recommendedCandidates: revisedPlan.deterministicCandidates
            .slice(0, 5)
            .map((c) => ({
              responderId: c.responderId,
              teamName: c.teamName,
              suitabilityScore: c.suitabilityScore,
              distanceMeters: c.distanceMeters,
              estimatedTravelMinutes: c.estimatedTravelMinutes,
              isStraightLineApprox: c.isStraightLineApprox,
              reasons: c.reasons,
            })),
        })
        .catch(() => {});
    } else {
      updatedPlan = await this.store.updatePlanStatus({
        planId: plan.planId,
        approvalStatus: input.decision,
        updatedAt: now,
      });
    }

    await this.store.saveCommanderAudit({
      auditId: `caud-${crypto.randomUUID()}`,
      planId: plan.planId,
      incidentId: plan.incidentId,
      divisionId: plan.divisionId,
      triggerEventId: plan.triggerEventId,
      modelName: plan.modelName,
      promptVersion: plan.promptVersion,
      approvalStatus: updatedPlan?.approvalStatus ?? input.decision,
      toolCallsUsed: plan.toolCallsUsed,
      latestOfficerDecisionId: decisionRecord.decisionId,
      createdAt: plan.createdAt,
      updatedAt: now,
    });

    return createAISuccessResponse({
      data: {
        plan: updatedPlan ?? plan,
        decision: decisionRecord,
        ...(revisedPlan ? { revisedPlan } : {}),
      },
      model: plan.modelName,
      processingTime: Date.now() - startedAt,
      requestId,
      status: "COMPLETED",
    });
  }

  async getCurrentSituation(params: {
    divisionId: string;
    incidentId?: string;
  }): Promise<ForestCommanderSituationSnapshot> {
    const [activeIncidents, teams, obstructions, activeRecommendations, summary] =
      await Promise.all([
        this.deps.operationalData.incidents.listActiveIncidents(),
        this.deps.operationalData.patrols.listPatrolTeams({ status: "AVAILABLE" }),
        this.deps.operationalData.routes.listActiveObstructions(),
        this.store.listActivePlans(params.divisionId),
        params.incidentId && this.deps.incidentSummarization
          ? this.deps.incidentSummarization.getLatestSummary(params.incidentId)
          : Promise.resolve(null),
      ]);

    return {
      divisionId: params.divisionId,
      activeIncidentsCount: activeIncidents.length,
      activeIncidents,
      availableTeamsCount: teams.length,
      activeObstructionsCount: obstructions.length,
      activeRecommendations,
      latestIncidentSummary: summary,
    };
  }
}

