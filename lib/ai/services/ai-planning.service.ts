import type { AiCommanderSpatialContract } from "@/src/contracts/ai.contract";
import { AIServiceError } from "../errors";
import { createAIErrorResponse } from "../response";
import {
  AIPlanningInputSchema,
  AIPlanningResultSchema,
  type AIPlanningInput,
  type AIPlanningResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  executeValidatedAIOperation,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const PLANNING_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL tactical response planner assisting Forest Officers.
Generate comparative response options, draft patrol assignment proposals, and draft community safety alerts based strictly on the provided incident, villages, candidate patrol scores, and road obstructions.
NON-NEGOTIABLE RULES:
- You are strictly advisory. Human officer approval is mandatory before any patrol is dispatched or any public safety alert is issued.
- Every item in patrolProposals and alertDrafts (both top-level and inside responseOptions) MUST have requiresOfficerApproval: true.
- Set top-level requiresOfficerApproval: true and advisoryOnly: true.
- Never invent teams, routes, or villages outside the provided input. Account for impassable obstructions and straight-line approximation flags.
- Output strictly valid JSON matching the schema.`;

export interface AIPlanningServiceDeps extends BaseAIServiceDeps {
  spatialContract?: AiCommanderSpatialContract;
}

/**
 * Service 9: AI Planning Service
 * Produces advisory multi-option response plans and draft alerts requiring explicit officer approval.
 */
export class AIPlanningService {
  constructor(private readonly deps: AIPlanningServiceDeps) {}

  async generatePlan(
    input: AIPlanningInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<AIPlanningResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.planningModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "AI_PLANNING",
      requestPrefix: "plan",
      input,
      inputSchema: AIPlanningInputSchema,
      modelOverride: targetModel,
      defaultModel: config.planningModel,
      context,
      requiresHumanApproval: true,
      summarizeOutput: (res) =>
        `incident=${res.incidentId}, options=${res.responseOptions.length}, proposals=${res.patrolProposals.length}, alerts=${res.alertDrafts.length}`,
      handler: async (validated, requestId) => {
        const startedAt = Date.now();
        let enrichedInput = validated;

        if (
          this.deps.spatialContract &&
          validated.candidateTeams.length === 0 &&
          validated.nearbyVillages.length === 0
        ) {
          const [spatialCtx, candidates] = await Promise.all([
            this.deps.spatialContract
              .getIncidentSpatialContext(validated.incidentId)
              .catch(() => null),
            this.deps.spatialContract
              .recommendPatrolCandidates({ incidentId: validated.incidentId })
              .catch(() => []),
          ]);

          if (spatialCtx) {
            enrichedInput = {
              ...validated,
              nearbyVillages: spatialCtx.nearbyVillages.map((v) => ({
                villageId: v.id,
                name: v.name,
                estimatedPopulation: v.population,
              })),
              activeObstructions: spatialCtx.activeObstructions.map((o) => ({
                obstructionId: o.id,
                reason: o.description,
                severity: o.severity,
              })),
              candidateTeams: candidates.map((c) => ({
                teamId: c.responderId,
                callSign: c.teamName,
                status: c.status,
                suitabilityScore: c.suitabilityScore,
                estimatedTravelMinutes: c.estimatedTravelMinutes,
                routeFeasible: c.routeFeasible,
                isStraightLineApprox: c.isStraightLineApprox,
              })),
            };
          }
        }

        const result = await this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: PLANNING_SYSTEM_INSTRUCTION,
          contents: JSON.stringify(enrichedInput, null, 2),
          schema: AIPlanningResultSchema,
          temperature: 0.2,
        });

        if (result.success && result.data) {
          const allProposalsApprovedFlag = [
            ...result.data.patrolProposals,
            ...result.data.responseOptions.flatMap((o) => o.patrolProposals),
          ].every((p) => p.requiresOfficerApproval === true);

          const allAlertsApprovedFlag = [
            ...result.data.alertDrafts,
            ...result.data.responseOptions.flatMap((o) => o.alertDrafts),
          ].every((a) => a.requiresOfficerApproval === true);

          if (!allProposalsApprovedFlag || !allAlertsApprovedFlag) {
            return createAIErrorResponse<AIPlanningResult>({
              error: new AIServiceError({
                code: "MALFORMED_RESPONSE",
                message:
                  "AI planning output violated mandatory requiresOfficerApproval=true guardrail.",
                retryable: false,
              }).toDetail(),
              model: result.model,
              processingTime: Date.now() - startedAt,
              requestId,
            });
          }

          return {
            ...result,
            status: "REQUIRES_REVIEW",
          };
        }

        return result;
      },
    });
  }
}

