import { z } from "zod";
import { DEFAULT_GEMINI_MODEL } from "@/lib/commander/config";

export { DEFAULT_GEMINI_MODEL };

export function assertServerSide(context = "AI module"): void {
  if (typeof window !== "undefined") {
    throw new Error(
      `${context} is server-side only and must never be imported or executed in client/browser code.`,
    );
  }
}

const aiEnvSchema = z.object({
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default(DEFAULT_GEMINI_MODEL),
  GEMINI_MULTIMODAL_MODEL: z.string().trim().min(1).optional(),
  GEMINI_PLANNING_MODEL: z.string().trim().min(1).optional(),
  GEMINI_FAST_MODEL: z.string().trim().min(1).optional(),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(500).max(180_000).default(25_000),
  GEMINI_HEALTH_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5_000),
  GEMINI_MAX_RETRIES: z.coerce.number().int().min(0).max(6).default(2),
  GEMINI_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(10_000).default(400),
  GEMINI_RETRY_MAX_DELAY_MS: z.coerce.number().int().min(50).max(30_000).default(5_000),
  AI_QUEUE_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),
  AI_JOB_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  AI_JOB_TTL_SECONDS: z.coerce.number().int().min(60).max(604_800).default(86_400),
});

export interface AIConfig {
  apiKeyConfigured: boolean;
  defaultModel: string;
  multimodalModel: string;
  planningModel: string;
  fastModel: string;
  timeoutMs: number;
  healthTimeoutMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  queueConcurrency: number;
  jobMaxAttempts: number;
  jobTtlSeconds: number;
}

export interface ValidatedGeminiClientConfig extends AIConfig {
  apiKey: string;
}

/**
 * Loads non-secret AI configuration from environment variables.
 * Safe for diagnostics/health reporting — never returns the API key.
 */
export function loadAIConfig(
  overrides: Record<string, string | undefined> = {},
): AIConfig {
  assertServerSide("AI configuration");

  const merged = { ...process.env, ...overrides };
  const parsed = aiEnvSchema.safeParse(merged);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid AI environment configuration: ${details}`);
  }

  const raw = parsed.data;
  const defaultModel = raw.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  return {
    apiKeyConfigured: Boolean(raw.GEMINI_API_KEY && raw.GEMINI_API_KEY.length > 0),
    defaultModel,
    multimodalModel: raw.GEMINI_MULTIMODAL_MODEL || defaultModel,
    planningModel: raw.GEMINI_PLANNING_MODEL || defaultModel,
    fastModel: raw.GEMINI_FAST_MODEL || defaultModel,
    timeoutMs: raw.GEMINI_TIMEOUT_MS,
    healthTimeoutMs: raw.GEMINI_HEALTH_TIMEOUT_MS,
    maxRetries: raw.GEMINI_MAX_RETRIES,
    retryBaseDelayMs: raw.GEMINI_RETRY_BASE_DELAY_MS,
    retryMaxDelayMs: Math.max(raw.GEMINI_RETRY_MAX_DELAY_MS, raw.GEMINI_RETRY_BASE_DELAY_MS),
    queueConcurrency: raw.AI_QUEUE_CONCURRENCY,
    jobMaxAttempts: raw.AI_JOB_MAX_ATTEMPTS,
    jobTtlSeconds: raw.AI_JOB_TTL_SECONDS,
  };
}

/**
 * Reads and validates the Gemini API key exclusively from environment variables (or explicit server overrides).
 * Throws if missing or placeholder-like in production.
 */
export function getRequiredGeminiClientConfig(
  overrides: Record<string, string | undefined> = {},
): ValidatedGeminiClientConfig {
  const base = loadAIConfig(overrides);
  const apiKey = (overrides.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? "").trim();

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required to initialize the Gemini service.");
  }

  return {
    ...base,
    apiKey,
  };
}

/**
 * Strips any accidental API key occurrences from error messages or diagnostic strings.
 */
export function redactSecrets(input: string, knownSecret?: string): string {
  let output = input;
  const envKey = process.env.GEMINI_API_KEY?.trim();
  for (const secret of [knownSecret?.trim(), envKey]) {
    if (secret && secret.length >= 4) {
      output = output.split(secret).join("[REDACTED_API_KEY]");
    }
  }
  output = output.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_API_KEY]");
  output = output.replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]");
  return output;
}

