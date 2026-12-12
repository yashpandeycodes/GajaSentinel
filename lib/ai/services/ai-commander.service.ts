import {
  createCommanderOrchestrator,
  parseCommanderEvent,
  shouldTriggerCommanderEvaluation,
  type CommanderEvent,
  type CommanderRecommendation,
  type OperationalDataPort,
  type RecommendationStorePort,
} from "@/lib/commander";
import type {
  AIProvider,
  ProviderGenerateRequest,
  ProviderResponse,
} from "@/lib/commander/providers/types";
import type { AiCommanderSpatialContract } from "@/src/contracts/ai.contract";
import { AIServiceError, classifyGeminiError } from "../errors";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
} from "../response";
import type {
  AIResponse,
  AIServiceRequestContext,
  GeminiConversationMessage,
  GeminiToolDeclaration,
} from "../types";
import type { AIAuditService } from "./ai-audit.service";
import type { GeminiClientService } from "./gemini-client.service";

export interface AICommanderEvaluationData {
  evaluated: boolean;
  reason?: string;
  event: CommanderEvent;
  recommendation: CommanderRecommendation | null;
  toolRoundsUsed: number;
  advisoryOnly: true;
  requiresOfficerApproval: true;
}

export interface AICommanderServiceDeps {
  geminiClient: GeminiClientService;
  auditService: AIAuditService;
  operationalData: OperationalDataPort;
  recommendationStore: RecommendationStorePort;
  spatialContract?: AiCommanderSpatialContract;
  providerOverride?: AIProvider;
  maxToolRounds?: number;
}

function buildProviderAdapter(
  geminiClient: GeminiClientService,
  modelOverride?: string,
  requestId?: string,
): { provider: AIProvider; getLastModel: () => string; getLastError: () => AIServiceError | null } {
  let lastModel = modelOverride ?? geminiClient.getConfig().planningModel;
  let lastError: AIServiceError | null = null;

  const provider: AIProvider = {
    providerName: "gemini-client-service",
    async generate(req: ProviderGenerateRequest): Promise<ProviderResponse> {
      const contents: GeminiConversationMessage[] = req.messages.map((m) => {
        if (m.role === "user") {
          return { role: "user", parts: [{ kind: "text", text: m.content }] };
        }
        if (m.role === "assistant") {
          return {
            role: "model",
            text: m.content,
            toolCalls: m.toolCalls?.map((tc) => ({
              callId: tc.callId,
              name: tc.name,
              arguments: tc.arguments,
              thoughtSignature:
                typeof tc.providerMetadata?.thoughtSignature === "string"
                  ? tc.providerMetadata.thoughtSignature
                  : undefined,
            })),
          };
        }
        return {
          role: "tool",
          toolResponses: m.toolResults.map((tr) => ({
            callId: tr.callId,
            name: tr.name,
            output: tr.output,
            isError: tr.isError,
          })),
        };
      });

      const tools: GeminiToolDeclaration[] | undefined = req.tools?.map((t) => ({
        name: t.name,
        description: t.description,
        parametersJsonSchema: t.parametersSchema,
      }));

      const res = await geminiClient.generate({
        requestId,
        model: lastModel,
        systemInstruction: req.systemInstruction,
        contents,
        tools,
        responseJsonSchema: req.responseSchema,
        temperature: req.temperature,
        maxOutputTokens: req.maxOutputTokens,
      });

      lastModel = res.model;

      if (!res.success || !res.data) {
        if (res.error) {
          lastError = new AIServiceError({
            code: res.error.code,
            message: res.error.message,
            retryable: res.error.retryable,
            statusCode: res.error.statusCode,
            details: res.error.details,
          });
        }
        if (res.error?.code === "SAFETY_BLOCKED") {
          return { toolCalls: [], finishReason: "SAFETY", modelId: res.model };
        }
        throw lastError ?? new Error("Gemini Commander generation failed.");
      }

      return {
        text: res.data.text,
        structuredOutput: res.data.parsedJson,
        toolCalls: res.data.toolCalls.map((tc) => ({
          callId: tc.callId,
          name: tc.name,
          arguments: tc.arguments,
          ...(tc.thoughtSignature
            ? { providerMetadata: { thoughtSignature: tc.thoughtSignature } }
            : {}),
        })),
        finishReason: res.data.finishReason,
        usage: res.data.usage,
        modelId: res.data.modelId,
      };
    },
  };

  return {
    provider,
    getLastModel: () => lastModel,
    getLastError: () => lastError,
  };
}

/**
 * Service 8: AI Commander Service
 * Evaluates verified operational events using controlled read-only tools and Gemini function calling.
 * Strictly advisory: recommendations always start as `PENDING_REVIEW` and never mutate incidents or dispatch teams.
 */
export class AICommanderService {
  constructor(private readonly deps: AICommanderServiceDeps) {}

  async evaluateEvent(
    rawEvent: unknown,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<AICommanderEvaluationData>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("cmd");
    const defaultModel =
      context?.modelOverride ?? this.deps.geminiClient.getConfig().planningModel;

    let event: CommanderEvent;
    try {
      event = parseCommanderEvent(rawEvent);
    } catch (err) {
      const errorRes = createAIErrorResponse<AICommanderEvaluationData>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message:
            err instanceof Error ? err.message : "Invalid Commander event payload.",
          retryable: false,
          statusCode: 400,
        }).toDetail(),
        model: defaultModel,
        processingTime: Date.now() - startedAt,
        requestId,
      });

      await this.deps.auditService.recordOperation({
        operation: "AI_COMMANDER",
        response: errorRes,
        context,
        requiresHumanApproval: true,
      });
      return errorRes;
    }

    const triggerCheck = shouldTriggerCommanderEvaluation(event);
    if (!triggerCheck.shouldEvaluate) {
      const ignoredRes = createAISuccessResponse<AICommanderEvaluationData>({
        data: {
          evaluated: false,
          reason: triggerCheck.reason,
          event,
          recommendation: null,
          toolRoundsUsed: 0,
          advisoryOnly: true,
          requiresOfficerApproval: true,
        },
        model: "deterministic-event-gate",
        processingTime: Date.now() - startedAt,
        requestId,
        status: "COMPLETED",
      });

      await this.deps.auditService.recordOperation({
        operation: "AI_COMMANDER",
        response: ignoredRes,
        context: { ...context, incidentId: event.incidentId },
        requiresHumanApproval: false,
        outputSummary: triggerCheck.reason,
      });
      return ignoredRes;
    }

    const adapter = buildProviderAdapter(
      this.deps.geminiClient,
      defaultModel,
      requestId,
    );
    const provider = this.deps.providerOverride ?? adapter.provider;

    const orchestrator = createCommanderOrchestrator({
      provider,
      operationalData: this.deps.operationalData,
      maxToolRounds: this.deps.maxToolRounds,
    });

    try {
      const result = await orchestrator.handleEvent(event);
      if (result.status === "IGNORED") {
        const res = createAISuccessResponse<AICommanderEvaluationData>({
          data: {
            evaluated: false,
            reason: result.reason,
            event: result.event,
            recommendation: null,
            toolRoundsUsed: 0,
            advisoryOnly: true,
            requiresOfficerApproval: true,
          },
          model: "deterministic-event-gate",
          processingTime: Date.now() - startedAt,
          requestId,
          status: "COMPLETED",
        });
        await this.deps.auditService.recordOperation({
          operation: "AI_COMMANDER",
          response: res,
          context: { ...context, incidentId: event.incidentId },
          requiresHumanApproval: false,
          outputSummary: result.reason,
        });
        return res;
      }

      // Persist ONLY validated PENDING_REVIEW recommendations to the advisory store
      await this.deps.recommendationStore.saveRecommendation(result.recommendation);

      const res = createAISuccessResponse<AICommanderEvaluationData>({
        data: {
          evaluated: true,
          event: result.event,
          recommendation: result.recommendation,
          toolRoundsUsed: result.toolRoundsUsed,
          advisoryOnly: true,
          requiresOfficerApproval: true,
        },
        model: adapter.getLastModel(),
        processingTime: Date.now() - startedAt,
        requestId,
        status: "REQUIRES_REVIEW",
      });

      await this.deps.auditService.recordOperation({
        operation: "AI_COMMANDER",
        response: res,
        context: {
          ...context,
          incidentId: result.recommendation.incidentId,
        },
        requiresHumanApproval: true,
        outputSummary: `recommendationId=${result.recommendation.recommendationId}, priority=${result.recommendation.priority}`,
      });

      return res;
    } catch (err) {
      const underlying = adapter.getLastError() ?? classifyGeminiError(err);
      const isMalformed =
        underlying.code === "UPSTREAM_ERROR" &&
        err instanceof Error &&
        (err.message.includes("non-JSON") ||
          err.message.includes("PENDING_REVIEW") ||
          err.name === "ZodError");

      const finalError = isMalformed
        ? new AIServiceError({
            code: "MALFORMED_RESPONSE",
            message: err instanceof Error ? err.message : "Invalid Commander output.",
            retryable: false,
          }).toDetail()
        : underlying.toDetail();

      const errorRes = createAIErrorResponse<AICommanderEvaluationData>({
        error: finalError,
        model: adapter.getLastModel(),
        processingTime: Date.now() - startedAt,
        requestId,
      });

      await this.deps.auditService.recordOperation({
        operation: "AI_COMMANDER",
        response: errorRes,
        context: { ...context, incidentId: event.incidentId },
        requiresHumanApproval: true,
      });

      return errorRes;
    }
  }
}

