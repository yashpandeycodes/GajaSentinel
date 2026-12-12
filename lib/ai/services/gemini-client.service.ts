import {
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type GetModelParameters,
  type Model,
  type Part,
} from "@google/genai";
import { z } from "zod";
import {
  assertServerSide,
  getRequiredGeminiClientConfig,
  loadAIConfig,
  redactSecrets,
  type AIConfig,
} from "../config";
import { AIServiceError, classifyGeminiError } from "../errors";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
} from "../response";
import type { GeminiHealthData } from "../schemas/intelligence.schemas";
import type {
  AIResponse,
  GeminiConversationMessage,
  GeminiGenerateOptions,
  GeminiGenerationResult,
  GeminiToolCallOutput,
  GeminiToolDeclaration,
  MultimodalPartInput,
} from "../types";

export interface GenAIClientLike {
  models: {
    generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
    get(params: GetModelParameters): Promise<Model>;
  };
}

export interface GeminiClientServiceOptions {
  envOverrides?: Record<string, string | undefined>;
  clientFactory?: (apiKey: string) => GenAIClientLike;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  disableJitter?: boolean;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AIServiceError({ code: "TIMEOUT", message: "Operation aborted.", retryable: false }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AIServiceError({ code: "TIMEOUT", message: "Operation aborted.", retryable: false }));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function toGeminiParts(parts: MultimodalPartInput[]): Part[] {
  return parts.map((part): Part => {
    switch (part.kind) {
      case "text":
        return { text: part.text };
      case "inlineData":
        return {
          inlineData: {
            mimeType: part.mimeType,
            data: part.dataBase64,
          },
        };
      case "fileUri":
        return {
          fileData: {
            mimeType: part.mimeType,
            fileUri: part.fileUri,
          },
        };
    }
  });
}

function toGeminiContents(
  contents: GeminiGenerateOptions["contents"],
): Content[] {
  if (typeof contents === "string") {
    return [{ role: "user", parts: [{ text: contents }] }];
  }

  if (contents.length === 0) {
    return [{ role: "user", parts: [{ text: "" }] }];
  }

  const first = contents[0] as MultimodalPartInput | GeminiConversationMessage;
  if ("kind" in first) {
    return [{ role: "user", parts: toGeminiParts(contents as MultimodalPartInput[]) }];
  }

  return (contents as GeminiConversationMessage[]).map((msg): Content => {
    if (msg.role === "user") {
      return {
        role: "user",
        parts: toGeminiParts(msg.parts),
      };
    }
    if (msg.role === "model") {
      const parts: Part[] = [];
      if (msg.text) {
        parts.push({ text: msg.text });
      }
      if (msg.toolCalls) {
        for (const tc of msg.toolCalls) {
          parts.push({
            functionCall: {
              id: tc.callId,
              name: tc.name,
              args: tc.arguments,
            },
            ...(tc.thoughtSignature ? { thoughtSignature: tc.thoughtSignature } : {}),
          });
        }
      }
      return { role: "model", parts };
    }
    return {
      role: "user",
      parts: msg.toolResponses.map(
        (tr): Part => ({
          functionResponse: {
            id: tr.callId,
            name: tr.name,
            response: tr.isError ? { error: tr.output } : { output: tr.output },
          },
        }),
      ),
    };
  });
}

function toFunctionDeclarations(
  tools?: GeminiToolDeclaration[],
): FunctionDeclaration[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: t.parametersJsonSchema,
  }));
}

function mapFinishReason(
  toolCallsCount: number,
  rawReason: string | undefined,
): GeminiGenerationResult["finishReason"] {
  if (toolCallsCount > 0) return "TOOL_CALLS";
  switch (rawReason) {
    case "STOP":
      return "STOP";
    case "MAX_TOKENS":
      return "MAX_TOKENS";
    case "SAFETY":
    case "RECITATION":
    case "BLOCKLIST":
    case "PROHIBITED_CONTENT":
    case "SPII":
      return "SAFETY";
    default:
      return "STOP";
  }
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

/**
 * Service 1: Gemini Client Service
 * Server-side wrapper around `@google/genai` supporting multimodal input, structured JSON outputs,
 * function calling, bounded retries, per-request timeouts, and secret-safe health checks.
 */
export class GeminiClientService {
  private readonly envOverrides: Record<string, string | undefined>;
  private readonly clientFactory: (apiKey: string) => GenAIClientLike;
  private readonly sleepFn: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly disableJitter: boolean;
  private cachedClient: { apiKey: string; client: GenAIClientLike } | null = null;

  constructor(options: GeminiClientServiceOptions = {}) {
    assertServerSide("GeminiClientService");
    this.envOverrides = options.envOverrides ?? {};
    this.clientFactory =
      options.clientFactory ?? ((apiKey) => new GoogleGenAI({ apiKey }));
    this.sleepFn = options.sleep ?? defaultSleep;
    this.disableJitter = options.disableJitter ?? false;
  }

  getConfig(): AIConfig {
    return loadAIConfig(this.envOverrides);
  }

  private getOrCreateClient(): { client: GenAIClientLike; config: ReturnType<typeof getRequiredGeminiClientConfig> } {
    const config = getRequiredGeminiClientConfig(this.envOverrides);
    if (this.cachedClient && this.cachedClient.apiKey === config.apiKey) {
      return { client: this.cachedClient.client, config };
    }
    const client = this.clientFactory(config.apiKey);
    this.cachedClient = { apiKey: config.apiKey, client };
    return { client, config };
  }

  private computeBackoffMs(attempt: number, baseMs: number, maxMs: number): number {
    const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt - 1)));
    if (this.disableJitter) return exp;
    const jitter = Math.floor(Math.random() * Math.max(1, Math.floor(exp * 0.25)));
    return Math.min(maxMs, exp + jitter);
  }

  private async runWithTimeout<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<T> {
    const controller = new AbortController();
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(
          new AIServiceError({
            code: "TIMEOUT",
            message: `Gemini API request timed out after ${timeoutMs}ms.`,
            retryable: true,
            statusCode: 504,
          }),
        );
      }, timeoutMs);
    });

    try {
      return await Promise.race([fn(controller.signal), timeoutPromise]);
    } catch (err) {
      if (timedOut) {
        throw new AIServiceError({
          code: "TIMEOUT",
          message: `Gemini API request timed out after ${timeoutMs}ms.`,
          retryable: true,
          statusCode: 504,
          cause: err,
        });
      }
      throw err;
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }
  }

  async generate(
    options: GeminiGenerateOptions,
  ): Promise<AIResponse<GeminiGenerationResult>> {
    assertServerSide("GeminiClientService.generate");
    const startedAt = Date.now();
    const requestId = options.requestId ?? generateAIRequestId("gem");
    const safeConfig = loadAIConfig(this.envOverrides);
    const targetModel = options.model ?? safeConfig.defaultModel;

    let apiKeyForRedaction: string | undefined;
    try {
      const { client, config } = this.getOrCreateClient();
      apiKeyForRedaction = config.apiKey;
      const model = options.model ?? config.defaultModel;
      const timeoutMs = options.timeoutMs ?? config.timeoutMs;
      const maxRetries = options.maxRetries ?? config.maxRetries;
      const functionDeclarations = toFunctionDeclarations(options.tools);
      const contents = toGeminiContents(options.contents);

      let lastError: AIServiceError | null = null;

      for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
        try {
          const sdkResponse = await this.runWithTimeout(
            (signal) =>
              client.models.generateContent({
                model,
                contents,
                config: {
                  abortSignal: signal,
                  httpOptions: { timeout: timeoutMs },
                  systemInstruction: options.systemInstruction,
                  temperature: options.temperature,
                  maxOutputTokens: options.maxOutputTokens,
                  ...(functionDeclarations
                    ? { tools: [{ functionDeclarations }] }
                    : {}),
                  ...(options.responseJsonSchema
                    ? {
                        responseMimeType: "application/json",
                        responseJsonSchema: options.responseJsonSchema,
                      }
                    : {}),
                },
              }),
            timeoutMs,
            options.abortSignal,
          );

          const candidate = sdkResponse.candidates?.[0];
          const candidateParts = candidate?.content?.parts ?? [];
          const partsWithCalls = candidateParts.filter(
            (p) => p.functionCall !== undefined,
          );

          const toolCalls: GeminiToolCallOutput[] =
            partsWithCalls.length > 0
              ? partsWithCalls.map((part, idx) => {
                  const fc = part.functionCall!;
                  return {
                    callId: fc.id ?? `gemini-call-${Date.now()}-${idx}`,
                    name: fc.name ?? "",
                    arguments: (fc.args as Record<string, unknown> | undefined) ?? {},
                    ...(part.thoughtSignature
                      ? { thoughtSignature: part.thoughtSignature }
                      : {}),
                  };
                })
              : (sdkResponse.functionCalls ?? []).map((fc, idx) => ({
                  callId: fc.id ?? `gemini-call-${Date.now()}-${idx}`,
                  name: fc.name ?? "",
                  arguments: (fc.args as Record<string, unknown> | undefined) ?? {},
                }));

          const rawFinish = candidate?.finishReason
            ? String(candidate.finishReason)
            : undefined;
          const finishReason = mapFinishReason(toolCalls.length, rawFinish);

          if (finishReason === "SAFETY") {
            return createAIErrorResponse<GeminiGenerationResult>({
              error: new AIServiceError({
                code: "SAFETY_BLOCKED",
                message: `Gemini blocked content generation (${rawFinish ?? "SAFETY"}).`,
                retryable: false,
                statusCode: 422,
              }).toDetail(),
              model: sdkResponse.modelVersion ?? model,
              processingTime: Date.now() - startedAt,
              requestId,
              status: "REQUIRES_REVIEW",
              knownSecret: apiKeyForRedaction,
            });
          }

          const text = sdkResponse.text;
          let parsedJson: unknown = undefined;

          if (options.responseJsonSchema && toolCalls.length === 0) {
            if (!text || text.trim().length === 0) {
              return createAIErrorResponse<GeminiGenerationResult>({
                error: new AIServiceError({
                  code: "MALFORMED_RESPONSE",
                  message: "Gemini returned an empty response when structured JSON was required.",
                  retryable: false,
                }).toDetail(),
                model: sdkResponse.modelVersion ?? model,
                processingTime: Date.now() - startedAt,
                requestId,
                knownSecret: apiKeyForRedaction,
              });
            }

            try {
              parsedJson = JSON.parse(extractJsonText(text));
            } catch {
              return createAIErrorResponse<GeminiGenerationResult>({
                error: new AIServiceError({
                  code: "MALFORMED_RESPONSE",
                  message: "Gemini returned invalid JSON that failed to parse.",
                  retryable: false,
                }).toDetail(),
                model: sdkResponse.modelVersion ?? model,
                processingTime: Date.now() - startedAt,
                requestId,
                knownSecret: apiKeyForRedaction,
              });
            }
          } else if (!text && toolCalls.length === 0) {
            return createAIErrorResponse<GeminiGenerationResult>({
              error: new AIServiceError({
                code: "MALFORMED_RESPONSE",
                message: "Gemini returned an empty response with neither text nor tool calls.",
                retryable: false,
              }).toDetail(),
              model: sdkResponse.modelVersion ?? model,
              processingTime: Date.now() - startedAt,
              requestId,
              knownSecret: apiKeyForRedaction,
            });
          }

          const result: GeminiGenerationResult = {
            text,
            parsedJson,
            toolCalls,
            finishReason,
            usage: sdkResponse.usageMetadata
              ? {
                  inputTokens: sdkResponse.usageMetadata.promptTokenCount,
                  outputTokens: sdkResponse.usageMetadata.candidatesTokenCount,
                  totalTokens: sdkResponse.usageMetadata.totalTokenCount,
                }
              : undefined,
            modelId: sdkResponse.modelVersion ?? model,
            attempts: attempt,
          };

          return createAISuccessResponse({
            data: result,
            model: result.modelId,
            processingTime: Date.now() - startedAt,
            requestId,
          });
        } catch (err) {
          const classified = classifyGeminiError(err, apiKeyForRedaction);
          lastError = classified;

          if (
            !classified.retryable ||
            attempt > maxRetries ||
            options.abortSignal?.aborted
          ) {
            break;
          }

          const delayMs = this.computeBackoffMs(
            attempt,
            config.retryBaseDelayMs,
            config.retryMaxDelayMs,
          );
          await this.sleepFn(delayMs, options.abortSignal);
        }
      }

      return createAIErrorResponse<GeminiGenerationResult>({
        error: lastError ?? new AIServiceError({
          code: "UPSTREAM_ERROR",
          message: "Gemini generation failed.",
          retryable: false,
        }),
        model: model,
        processingTime: Date.now() - startedAt,
        requestId,
        knownSecret: apiKeyForRedaction,
      });
    } catch (err) {
      const classified = classifyGeminiError(err, apiKeyForRedaction);
      return createAIErrorResponse<GeminiGenerationResult>({
        error: classified.toDetail(),
        model: targetModel,
        processingTime: Date.now() - startedAt,
        requestId,
        knownSecret: apiKeyForRedaction,
      });
    }
  }

  /**
   * Generates a structured JSON response and validates it strictly against a Zod schema before returning.
   */
  async generateStructured<T>(
    options: Omit<GeminiGenerateOptions, "responseJsonSchema" | "tools"> & {
      schema: z.ZodType<T>;
    },
  ): Promise<AIResponse<T>> {
    const jsonSchema = z.toJSONSchema(options.schema) as Record<string, unknown>;
    const rawResponse = await this.generate({
      ...options,
      responseJsonSchema: jsonSchema,
    });

    if (!rawResponse.success || !rawResponse.data) {
      return {
        success: false,
        status: rawResponse.status === "REQUIRES_REVIEW" ? "REQUIRES_REVIEW" : "FAILED",
        data: null,
        error: rawResponse.error,
        model: rawResponse.model,
        processingTime: rawResponse.processingTime,
        requestId: rawResponse.requestId,
      };
    }

    const validation = options.schema.safeParse(rawResponse.data.parsedJson);
    if (!validation.success) {
      return createAIErrorResponse<T>({
        error: new AIServiceError({
          code: "MALFORMED_RESPONSE",
          message: "Gemini response failed structured schema validation.",
          retryable: false,
          details: validation.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        }).toDetail(),
        model: rawResponse.model,
        processingTime: rawResponse.processingTime,
        requestId: rawResponse.requestId,
      });
    }

    return createAISuccessResponse({
      data: validation.data,
      model: rawResponse.model,
      processingTime: rawResponse.processingTime,
      requestId: rawResponse.requestId,
    });
  }

  /**
   * Lightweight health check verifying Gemini API key configuration and model reachability
   * without consuming generation tokens or exposing credentials.
   */
  async checkHealth(options?: {
    model?: string;
    timeoutMs?: number;
    requestId?: string;
  }): Promise<AIResponse<GeminiHealthData>> {
    assertServerSide("GeminiClientService.checkHealth");
    const startedAt = Date.now();
    const requestId = options?.requestId ?? generateAIRequestId("ai-health");
    const safeConfig = loadAIConfig(this.envOverrides);
    const targetModel = options?.model ?? safeConfig.defaultModel;
    const timeoutMs = options?.timeoutMs ?? safeConfig.healthTimeoutMs;
    const checkedAt = new Date().toISOString();

    if (!safeConfig.apiKeyConfigured) {
      const error = new AIServiceError({
        code: "GEMINI_NOT_CONFIGURED",
        message: "GEMINI_API_KEY is not configured on the server.",
        retryable: false,
        statusCode: 503,
      }).toDetail();

      return {
        success: false,
        status: "FAILED",
        data: {
          configured: false,
          reachable: false,
          healthStatus: "unconfigured",
          model: targetModel,
          latencyMs: Math.max(0, Date.now() - startedAt),
          checkedAt,
          reason: error.message,
        },
        error,
        model: targetModel,
        processingTime: Math.max(0, Date.now() - startedAt),
        requestId,
      };
    }

    let apiKeyForRedaction: string | undefined;
    try {
      const { client, config } = this.getOrCreateClient();
      apiKeyForRedaction = config.apiKey;
      const modelInfo = await this.runWithTimeout(
        (signal) =>
          client.models.get({
            model: targetModel,
            config: {
              abortSignal: signal,
              httpOptions: { timeout: timeoutMs },
            },
          }),
        timeoutMs,
      );

      const latencyMs = Math.max(0, Date.now() - startedAt);
      const resolvedModel = modelInfo.name?.replace(/^models\//, "") || targetModel;

      return createAISuccessResponse({
        data: {
          configured: true,
          reachable: true,
          healthStatus: "healthy",
          model: resolvedModel,
          latencyMs,
          checkedAt,
        },
        model: resolvedModel,
        processingTime: latencyMs,
        requestId,
      });
    } catch (err) {
      const classified = classifyGeminiError(err, apiKeyForRedaction);
      const latencyMs = Math.max(0, Date.now() - startedAt);
      const healthStatus =
        classified.code === "RATE_LIMITED" || classified.code === "TIMEOUT"
          ? "degraded"
          : "unavailable";

      return {
        success: false,
        status: "FAILED",
        data: {
          configured: true,
          reachable: false,
          healthStatus,
          model: targetModel,
          latencyMs,
          checkedAt,
          reason: redactSecrets(classified.message, apiKeyForRedaction),
        },
        error: classified.toDetail(),
        model: targetModel,
        processingTime: latencyMs,
        requestId,
      };
    }
  }
}

