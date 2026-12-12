import type { AIAnalysisStorePort } from "../ports/ai-store.port";
import {
  VoiceIntelligenceInputSchema,
  VoiceIntelligenceResultSchema,
  type VoiceIntelligenceInput,
  type VoiceIntelligenceResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext, MultimodalPartInput } from "../types";
import {
  executeValidatedAIOperation,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const VOICE_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL Odia & Multilingual Field Voice Intelligence Assistant for Odisha human-elephant conflict reporting.

CAPABILITIES & TASKS:
1. Detect the spoken language (use ISO-style codes: "or" for Odia, "en" for English, "or-en" for mixed Odia-English, "hi" for Hindi, or "unknown" if unintelligible/silent).
2. Transcribe Odia speech (in Odia script), English speech, or mixed-language speech accurately in originalTranscript without silently altering its original meaning.
3. Generate an accurate English translation in translatedTranscript (or null if no speech is detected).
4. Generate:
   - englishOperationalSummary: concise operational summary for Forest Officers.
   - odiaCitizenSummary: clear, respectful Odia-language summary preserving the citizen's reported meaning.
5. Extract ONLY explicitly stated details:
   - incidentType, incidentDescription, reportedCount, locationDescription, nearbyLandmarks, movementDirection, approximateSightingTime, peopleOrCropsAtRisk, urgencyIndicators, uncertaintyNotes.

STRICT GUARDRAILS:
- NEVER invent missing details (do NOT guess counts, landmarks, movement direction, or times not spoken). Use null for any absent scalar field and [] for absent lists.
- If no speech is detected or audio is silent/unintelligible, set speechDetected: false (or audioQuality: "SILENT" | "UNINTELLIGIBLE"), originalTranscript: null, translatedTranscript: null, and document the issue in uncertaintyNotes.
- If background noise or distortion degrades words, note every ambiguity in uncertaintyNotes.
- Voice interpretation NEVER independently verifies an incident. Always set requiresHumanVerification: true and advisoryOnly: true.
- Output strictly valid JSON matching the schema.`;

export interface VoiceIntelligenceServiceDeps extends BaseAIServiceDeps {
  analysisStore?: AIAnalysisStorePort;
}

/**
 * Service 3: Odia Multilingual Voice Intelligence Service
 * Transcribes, translates, and extracts structured sighting details from citizen voice recordings.
 */
export class VoiceIntelligenceService {
  constructor(private readonly deps: VoiceIntelligenceServiceDeps) {}

  async analyzeVoice(
    input: VoiceIntelligenceInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<VoiceIntelligenceResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.multimodalModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "VOICE_INTELLIGENCE",
      requestPrefix: "voice",
      input,
      inputSchema: VoiceIntelligenceInputSchema,
      modelOverride: targetModel,
      defaultModel: config.multimodalModel,
      context,
      requiresHumanApproval: true,
      summarizeOutput: (res) =>
        `lang=${res.detectedLanguage}, speech=${res.speechDetected}, type=${res.incidentType}, count=${res.reportedCount ?? "null"}`,
      handler: async (validated, requestId) => {
        const audioPart: MultimodalPartInput = validated.audio.dataBase64
          ? {
              kind: "inlineData",
              mimeType: validated.audio.mimeType,
              dataBase64: validated.audio.dataBase64,
            }
          : {
              kind: "fileUri",
              mimeType: validated.audio.mimeType,
              fileUri: validated.audio.fileUri!,
            };

        const promptText = [
          "Transcribe and analyze this citizen sighting voice recording.",
          "Preserve the original transcript verbatim, generate an English translation + operational summary, and an Odia citizen summary.",
          "Use null for any detail not explicitly stated in the audio.",
          validated.expectedLanguageHint
            ? `Expected language hint: ${validated.expectedLanguageHint}`
            : "",
          validated.locationContext
            ? `Location context: ${validated.locationContext}`
            : "",
        ]
          .filter(Boolean)
          .join("\n");

        const result = await this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: VOICE_SYSTEM_INSTRUCTION,
          contents: [{ kind: "text", text: promptText }, audioPart],
          schema: VoiceIntelligenceResultSchema,
          temperature: 0.1,
        });

        const reportId = validated.reportId ?? context?.reportId;
        if (reportId && this.deps.analysisStore) {
          if (result.success && result.data) {
            const elephantMentioned =
              result.data.incidentType !== "no_incident_reported" &&
              result.data.incidentType !== "unclear" &&
              result.data.speechDetected;
            await this.deps.analysisStore.saveAnalysis({
              reportId,
              modelName: result.model,
              status: "REQUIRES_REVIEW",
              elephantDetected: result.data.speechDetected ? elephantMentioned : null,
              elephantCount: result.data.reportedCount,
              confidence: result.data.confidence,
              riskLevel: result.data.suggestedRiskLevel,
              summary: result.data.englishOperationalSummary,
              observations: {
                detectedLanguage: result.data.detectedLanguage,
                speechDetected: result.data.speechDetected,
                audioQuality: result.data.audioQuality,
                originalTranscript: result.data.originalTranscript,
                translatedTranscript: result.data.translatedTranscript,
                odiaCitizenSummary: result.data.odiaCitizenSummary,
                nearbyLandmarks: result.data.nearbyLandmarks,
                movementDirection: result.data.movementDirection,
                approximateSightingTime: result.data.approximateSightingTime,
                peopleOrCropsAtRisk: result.data.peopleOrCropsAtRisk,
                urgencyIndicators: result.data.urgencyIndicators,
                uncertaintyNotes: result.data.uncertaintyNotes,
              },
              rawResponse: result.data as unknown as Record<string, unknown>,
              requiresHumanVerification: true,
              completedAt: new Date(),
            });
          } else {
            await this.deps.analysisStore.saveAnalysis({
              reportId,
              modelName: result.model,
              status: "FAILED",
              errorMessage: result.error?.message ?? "Voice analysis failed.",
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
