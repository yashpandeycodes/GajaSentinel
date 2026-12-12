import type { AIAnalysisStorePort } from "../ports/ai-store.port";
import {
  ImageIntelligenceInputSchema,
  ImageIntelligenceResultSchema,
  type ImageIntelligenceInput,
  type ImageIntelligenceResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext, MultimodalPartInput } from "../types";
import {
  executeValidatedAIOperation,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const IMAGE_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL multimodal wildlife evidence triage assistant for Odisha forest divisions.
Analyze the submitted photograph strictly as visual evidence assistance for Forest Officers.

ANALYSE THE IMAGE FOR:
1. Whether an elephant is visibly present (possibleElephantPresent).
2. Whether multiple elephants are visible (multipleElephantsVisible) and an approximate visible count when possible (visibleCountEstimate).
3. Image quality: whether the photo is blurry (isBlurry), dark (isDark), or has insufficient visual evidence (insufficientEvidence).
4. Observable environmental details (vegetation, forest edge, road, crop field, lighting, fencing) and elephant indicators.
5. Whether human presence is visibly apparent (visibleHumanPresence).

NON-NEGOTIABLE GUARDRAILS:
- Do NOT infer exact GPS coordinates, exact individual elephant identity, movement direction, or dangerous/aggressive behaviour from an image alone without supporting evidence.
- Distinguish visual evidence confidence (evidenceConfidence.level: NONE/LOW/MEDIUM/HIGH) from verified incident confidence.
- Set evidenceConfidence.isCalibratedProbability: false and explain in calibrationNote that qualitative evidence confidence is NOT a calibrated statistical probability.
- List ambiguities, occlusions, motion blur, or lighting limitations in uncertaintyNotes.
- Always set requiresHumanVerification: true and advisoryOnly: true.
- Output strictly valid JSON matching the schema.`;

const EVIDENCE_LEVEL_SCORE: Record<
  ImageIntelligenceResult["evidenceConfidence"]["level"],
  number
> = {
  NONE: 0.0,
  LOW: 0.3,
  MEDIUM: 0.6,
  HIGH: 0.85,
};

export interface ImageIntelligenceServiceDeps extends BaseAIServiceDeps {
  analysisStore?: AIAnalysisStorePort;
}

/**
 * Service 2: Image Intelligence Service
 * Performs multimodal visual evidence triage on sighting photos and persists
 * validated advisory records into `AIAnalysisStorePort` (never mutating verified incidents).
 */
export class ImageIntelligenceService {
  constructor(private readonly deps: ImageIntelligenceServiceDeps) {}

  async analyzeImage(
    input: ImageIntelligenceInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<ImageIntelligenceResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.multimodalModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "IMAGE_INTELLIGENCE",
      requestPrefix: "img",
      input,
      inputSchema: ImageIntelligenceInputSchema,
      modelOverride: targetModel,
      defaultModel: config.multimodalModel,
      context,
      requiresHumanApproval: true,
      summarizeOutput: (res) =>
        `possibleElephant=${res.possibleElephantPresent}, approxCount=${res.visibleCountEstimate.approximate ?? "unknown"}, quality=${res.imageQuality.qualityRating}, evidence=${res.evidenceConfidence.level}`,
      handler: async (validated, requestId) => {
        const mediaPart: MultimodalPartInput = validated.image.dataBase64
          ? {
              kind: "inlineData",
              mimeType: validated.image.mimeType,
              dataBase64: validated.image.dataBase64,
            }
          : {
              kind: "fileUri",
              mimeType: validated.image.mimeType,
              fileUri: validated.image.fileUri!,
            };

        const promptText = [
          "Analyze this citizen sighting photograph as visual evidence assistance.",
          "Remember: do NOT infer GPS coordinates, elephant identity, movement direction, or dangerous behaviour from the image alone.",
          validated.reporterNotes ? `Reporter context note: ${validated.reporterNotes}` : "",
          validated.observedAt ? `Observed at: ${validated.observedAt}` : "",
        ]
          .filter(Boolean)
          .join("\n");

        const result = await this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: IMAGE_SYSTEM_INSTRUCTION,
          contents: [{ kind: "text", text: promptText }, mediaPart],
          schema: ImageIntelligenceResultSchema,
          temperature: 0.1,
        });

        const reportId = validated.reportId ?? context?.reportId;
        if (reportId && this.deps.analysisStore) {
          if (result.success && result.data) {
            await this.deps.analysisStore.saveAnalysis({
              reportId,
              modelName: result.model,
              status: "REQUIRES_REVIEW",
              elephantDetected: result.data.possibleElephantPresent,
              elephantCount: result.data.visibleCountEstimate.approximate,
              confidence: EVIDENCE_LEVEL_SCORE[result.data.evidenceConfidence.level],
              riskLevel: result.data.suggestedRiskLevel,
              summary: result.data.summary,
              observations: result.data.observations,
              rawResponse: result.data as unknown as Record<string, unknown>,
              requiresHumanVerification: true,
              completedAt: new Date(),
            });
          } else {
            await this.deps.analysisStore.saveAnalysis({
              reportId,
              modelName: result.model,
              status: "FAILED",
              errorMessage: result.error?.message ?? "Image analysis failed.",
              requiresHumanVerification: true,
              completedAt: new Date(),
            });
          }
        }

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
