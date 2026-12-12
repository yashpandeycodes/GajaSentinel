import {
  SituationBriefingInputSchema,
  SituationBriefingResultSchema,
  type SituationBriefingInput,
  type SituationBriefingResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  executeValidatedAIOperation,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const BRIEFING_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL Division Situation Briefing Officer Assistant.
Synthesize division-wide active incidents, pending verification backlog, patrol capacity, and route obstructions into an actionable shift briefing for Forest Officers.
RULES:
- Distinguish verified incidents from unverified pending reports.
- Any publicAdvisoryDrafts MUST have requiresOfficerApproval: true.
- Set requiresOfficerApproval: true and advisoryOnly: true.
- Never invent incident IDs, village IDs, or patrol metrics absent from the input.
- Output strictly valid JSON matching the schema.`;

/**
 * Service 10: Situation Briefing Service
 * Produces division-level operational shift briefings and hotspot assessments.
 */
export class SituationBriefingService {
  constructor(private readonly deps: BaseAIServiceDeps) {}

  async generateBriefing(
    input: SituationBriefingInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<SituationBriefingResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.planningModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "SITUATION_BRIEFING",
      requestPrefix: "brief",
      input,
      inputSchema: SituationBriefingInputSchema,
      modelOverride: targetModel,
      defaultModel: config.planningModel,
      context,
      requiresHumanApproval: true,
      summarizeOutput: (res) =>
        `division=${res.divisionId}, threat=${res.overallThreatLevel}, hotspots=${res.hotspotSummaries.length}`,
      handler: async (validated, requestId) => {
        const result = await this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: BRIEFING_SYSTEM_INSTRUCTION,
          contents: JSON.stringify(validated, null, 2),
          schema: SituationBriefingResultSchema,
          temperature: 0.2,
        });

        if (result.success && result.data) {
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

