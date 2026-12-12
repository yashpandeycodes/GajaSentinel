import { z } from "zod";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

const GeminiConfigSchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(1, "GEMINI_API_KEY is required to initialize the Gemini provider."),
  model: z.string().trim().min(1).default(DEFAULT_GEMINI_MODEL),
});

export type GeminiConfig = z.infer<typeof GeminiConfigSchema>;

export interface CommanderConfig {
  gemini: {
    apiKeyConfigured: boolean;
    model: string;
  };
}

function assertServerSide(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "Commander configuration is server-side only and must not be accessed in client code.",
    );
  }
}

/**
 * Returns non-secret Commander configuration metadata safe for server diagnostics.
 */
export function getCommanderConfig(): CommanderConfig {
  assertServerSide();

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const apiKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

  return {
    gemini: {
      apiKeyConfigured,
      model,
    },
  };
}

/**
 * Validates and returns the server-side Gemini provider configuration.
 * Intended to be called only when initializing the Gemini provider adapter.
 */
export function getValidatedGeminiConfig(): GeminiConfig {
  assertServerSide();

  return GeminiConfigSchema.parse({
    apiKey: process.env.GEMINI_API_KEY ?? "",
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  });
}
