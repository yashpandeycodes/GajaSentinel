import { z } from "zod";
import { AIServiceError } from "../errors";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
} from "../response";
import type {
  AIOperationType,
  AIProcessingStatus,
  AIResponse,
  AIServiceRequestContext,
} from "../types";
import type { AIAuditService } from "./ai-audit.service";
import type { GeminiClientService } from "./gemini-client.service";

export interface BaseAIServiceDeps {
  geminiClient: GeminiClientService;
  auditService: AIAuditService;
}

/**
 * Shared execution wrapper guaranteeing:
 * 1. Input Zod validation
 * 2. Consistent `AIResponse<T>` envelope
 * 3. Processing status lifecycle
 * 4. Mandatory audit logging without leaking secrets
 */
export async function executeValidatedAIOperation<TInput, TOutput>(params: {
  deps: BaseAIServiceDeps;
  operation: AIOperationType;
  requestPrefix: string;
  input: unknown;
  inputSchema: z.ZodType<TInput>;
  modelOverride?: string;
  defaultModel: string;
  context?: AIServiceRequestContext;
  requiresHumanApproval?: boolean;
  summarizeOutput?: (output: TOutput) => string;
  handler: (validatedInput: TInput, requestId: string) => Promise<AIResponse<TOutput>>;
}): Promise<AIResponse<TOutput>> {
  const startedAt = Date.now();
  const requestId = params.context?.requestId ?? generateAIRequestId(params.requestPrefix);
  const model = params.modelOverride ?? params.defaultModel;

  const parsedInput = params.inputSchema.safeParse(params.input);
  if (!parsedInput.success) {
    const errorRes = createAIErrorResponse<TOutput>({
      error: new AIServiceError({
        code: "VALIDATION_ERROR",
        message: `Invalid input for ${params.operation}.`,
        retryable: false,
        statusCode: 400,
        details: parsedInput.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      }).toDetail(),
      model,
      processingTime: Date.now() - startedAt,
      requestId,
    });

    await params.deps.auditService.recordOperation({
      operation: params.operation,
      response: errorRes,
      context: params.context,
      requiresHumanApproval: params.requiresHumanApproval ?? true,
    });

    return errorRes;
  }

  const response = await params.handler(parsedInput.data, requestId);

  const normalized: AIResponse<TOutput> = {
    ...response,
    requestId,
    processingTime: Math.max(response.processingTime, Date.now() - startedAt),
  };

  await params.deps.auditService.recordOperation({
    operation: params.operation,
    response: normalized,
    context: params.context,
    requiresHumanApproval: params.requiresHumanApproval ?? true,
    outputSummary:
      normalized.success && normalized.data && params.summarizeOutput
        ? params.summarizeOutput(normalized.data)
        : undefined,
  });

  return normalized;
}

export function buildDeterministicSuccess<T>(params: {
  data: T;
  model: string;
  startedAt: number;
  requestId: string;
  status?: Exclude<AIProcessingStatus, "FAILED">;
}): AIResponse<T> {
  return createAISuccessResponse({
    data: params.data,
    model: params.model,
    processingTime: Date.now() - params.startedAt,
    requestId: params.requestId,
    status: params.status ?? "COMPLETED",
  });
}

export function haversineDistanceMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const earthRadiusMeters = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * earthRadiusMeters * Math.asin(Math.sqrt(h)));
}

