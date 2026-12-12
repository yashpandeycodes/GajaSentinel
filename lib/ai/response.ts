import crypto from "node:crypto";
import { classifyGeminiError } from "./errors";
import type { AIErrorDetail, AIProcessingStatus, AIResponse } from "./types";

export function generateAIRequestId(prefix = "ai"): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function createAISuccessResponse<T>(params: {
  data: T;
  model: string;
  processingTime: number;
  requestId: string;
  status?: Exclude<AIProcessingStatus, "FAILED">;
}): AIResponse<T> {
  return {
    success: true,
    status: params.status ?? "COMPLETED",
    data: params.data,
    error: null,
    model: params.model,
    processingTime: Math.max(0, Math.round(params.processingTime)),
    requestId: params.requestId,
  };
}

export function createAIErrorResponse<T = null>(params: {
  error: AIErrorDetail | unknown;
  model: string;
  processingTime: number;
  requestId: string;
  status?: Extract<AIProcessingStatus, "FAILED" | "REQUIRES_REVIEW">;
  knownSecret?: string;
}): AIResponse<T> {
  const detail: AIErrorDetail =
    typeof params.error === "object" &&
    params.error !== null &&
    "code" in params.error &&
    "message" in params.error &&
    "retryable" in params.error
      ? (params.error as AIErrorDetail)
      : classifyGeminiError(params.error, params.knownSecret).toDetail();

  return {
    success: false,
    status: params.status ?? "FAILED",
    data: null,
    error: detail,
    model: params.model,
    processingTime: Math.max(0, Math.round(params.processingTime)),
    requestId: params.requestId,
  };
}

