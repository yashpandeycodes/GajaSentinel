import { ApiError } from "@google/genai";
import { redactSecrets } from "./config";
import type { AIErrorCode, AIErrorDetail } from "./types";

export class AIServiceError extends Error {
  readonly code: AIErrorCode;
  readonly retryable: boolean;
  readonly statusCode?: number;
  readonly details?: unknown;

  constructor(params: {
    code: AIErrorCode;
    message: string;
    retryable: boolean;
    statusCode?: number;
    details?: unknown;
    cause?: unknown;
  }) {
    super(redactSecrets(params.message), { cause: params.cause });
    this.name = "AIServiceError";
    this.code = params.code;
    this.retryable = params.retryable;
    this.statusCode = params.statusCode;
    this.details = params.details;
  }

  toDetail(): AIErrorDetail {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(this.statusCode !== undefined ? { statusCode: this.statusCode } : {}),
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

function extractHttpStatus(err: unknown): number | undefined {
  if (err instanceof ApiError) {
    return err.status;
  }
  if (typeof err === "object" && err !== null) {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === "number") return rec.status;
    if (typeof rec.statusCode === "number") return rec.statusCode;
    if (typeof rec.code === "number") return rec.code;
  }
  return undefined;
}

function extractMessage(err: unknown, knownSecret?: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "Unknown Gemini service error";
  return redactSecrets(raw, knownSecret);
}

/**
 * Classifies SDK, HTTP, timeout, and validation errors into structured `AIServiceError` instances
 * with accurate `retryable` flags and zero secret leakage.
 */
export function classifyGeminiError(
  err: unknown,
  knownSecret?: string,
): AIServiceError {
  if (err instanceof AIServiceError) {
    return err;
  }

  const statusCode = extractHttpStatus(err);
  const message = extractMessage(err, knownSecret);
  const lower = message.toLowerCase();
  const errName = err instanceof Error ? err.name.toLowerCase() : "";

  if (
    errName === "aborterror" ||
    errName === "timeouterror" ||
    lower.includes("timed out") ||
    lower.includes("timeout") ||
    lower.includes("etimedout") ||
    lower.includes("aborted")
  ) {
    return new AIServiceError({
      code: "TIMEOUT",
      message: message || "Gemini request timed out.",
      retryable: true,
      statusCode: statusCode ?? 504,
      cause: err,
    });
  }

  if (lower.includes("gemini_api_key is required") || lower.includes("not configured")) {
    return new AIServiceError({
      code: "GEMINI_NOT_CONFIGURED",
      message,
      retryable: false,
      statusCode: 503,
      cause: err,
    });
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthorized")
  ) {
    return new AIServiceError({
      code: "INVALID_API_KEY",
      message: "Gemini API authentication failed. Verify server GEMINI_API_KEY configuration.",
      retryable: false,
      statusCode: statusCode ?? 401,
      cause: err,
    });
  }

  if (
    statusCode === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("too many requests")
  ) {
    const isHardQuota = lower.includes("quota exceeded") && !lower.includes("rate");
    return new AIServiceError({
      code: isHardQuota ? "QUOTA_EXCEEDED" : "RATE_LIMITED",
      message: message || "Gemini API rate limit or quota exceeded.",
      retryable: true,
      statusCode: 429,
      cause: err,
    });
  }

  if (
    statusCode === 404 ||
    (lower.includes("model") &&
      (lower.includes("not found") ||
        lower.includes("unavailable") ||
        lower.includes("not supported")))
  ) {
    return new AIServiceError({
      code: "MODEL_UNAVAILABLE",
      message: message || "Configured Gemini model is unavailable or unsupported.",
      retryable: false,
      statusCode: statusCode ?? 404,
      cause: err,
    });
  }

  if (statusCode === 400 || lower.includes("invalid_argument")) {
    return new AIServiceError({
      code: "VALIDATION_ERROR",
      message,
      retryable: false,
      statusCode: 400,
      cause: err,
    });
  }

  if (
    statusCode === 500 ||
    statusCode === 502 ||
    statusCode === 503 ||
    statusCode === 504 ||
    lower.includes("unavailable") ||
    lower.includes("econnreset") ||
    lower.includes("econnrefused") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  ) {
    return new AIServiceError({
      code: statusCode === 503 ? "MODEL_UNAVAILABLE" : "UPSTREAM_ERROR",
      message: message || "Temporary Gemini upstream service error.",
      retryable: true,
      statusCode: statusCode ?? 503,
      cause: err,
    });
  }

  return new AIServiceError({
    code: "UPSTREAM_ERROR",
    message: message || "Gemini API request failed.",
    retryable: false,
    statusCode,
    cause: err,
  });
}

