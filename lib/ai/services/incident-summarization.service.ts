import {
  IncidentSummarizationInputSchema,
  IncidentSummaryResultSchema,
  type IncidentSummarizationInput,
  type IncidentSummaryResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  executeValidatedAIOperation,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const SUMMARIZATION_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL incident briefing summarizer for forest officers.
Produce a concise, factual operational summary from the incident record, linked sighting reports, and timeline notes.
RULES:
- Strictly separate officer-verified facts (verifiedFacts) from unverified citizen/sensor claims (unverifiedClaims).
- Never invent field actions, patrol dispatches, or verification decisions not present in the input.
- Always set advisoryOnly: true.
- Output strictly valid JSON matching the schema.`;

/**
 * Service 7: Incident Summarization Service
 * Produces officer-ready factual summaries distinguishing verified facts from unverified claims.
 */
export class IncidentSummarizationService {
  constructor(private readonly deps: BaseAIServiceDeps) {}

  async summarize(
    input: IncidentSummarizationInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<IncidentSummaryResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.defaultModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "INCIDENT_SUMMARIZATION",
      requestPrefix: "sum",
      input,
      inputSchema: IncidentSummarizationInputSchema,
      modelOverride: targetModel,
      defaultModel: config.defaultModel,
      context,
      requiresHumanApproval: false,
      summarizeOutput: (res) => res.headline,
      handler: async (validated, requestId) => {
        const prompt = JSON.stringify(validated, null, 2);

        return this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: SUMMARIZATION_SYSTEM_INSTRUCTION,
          contents: prompt,
          schema: IncidentSummaryResultSchema,
          temperature: 0.2,
        });
      },
    });
  }
}

