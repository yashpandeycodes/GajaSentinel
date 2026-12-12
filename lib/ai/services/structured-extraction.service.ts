import {
  StructuredExtractionInputSchema,
  StructuredExtractionResultSchema,
  type StructuredExtractionInput,
  type StructuredExtractionResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  executeValidatedAIOperation,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const EXTRACTION_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL structured report extraction engine.
Convert unstructured citizen sightings, patrol logs, or voice transcripts into normalized, officer-reviewable structured fields.
RULES:
- Extract only facts supported by the input text and hints. List missing critical details in missingCriticalFields.
- Never assume an incident is verified. Always set requiresHumanVerification: true and advisoryOnly: true.
- Output strictly valid JSON matching the schema.`;

/**
 * Service 4: Structured Extraction Service
 * Normalizes unstructured field narratives into validated structured entities and risk clues.
 */
export class StructuredExtractionService {
  constructor(private readonly deps: BaseAIServiceDeps) {}

  async extract(
    input: StructuredExtractionInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<StructuredExtractionResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.fastModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "STRUCTURED_EXTRACTION",
      requestPrefix: "extract",
      input,
      inputSchema: StructuredExtractionInputSchema,
      modelOverride: targetModel,
      defaultModel: config.fastModel,
      context,
      requiresHumanApproval: true,
      summarizeOutput: (res) =>
        `conflict=${res.damageOrConflictType}, count=${res.elephantCountEstimate ?? "unknown"}, risk=${res.suggestedRiskLevel}`,
      handler: async (validated, requestId) => {
        const prompt = JSON.stringify(
          {
            sourceType: validated.sourceType,
            rawText: validated.rawText,
            locationHint: validated.locationHint ?? null,
          },
          null,
          2,
        );

        return this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
          contents: prompt,
          schema: StructuredExtractionResultSchema,
          temperature: 0.1,
        });
      },
    });
  }
}

