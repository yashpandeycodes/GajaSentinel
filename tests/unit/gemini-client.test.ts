import { ApiError } from "@google/genai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  GeminiClientService,
  type GenAIClientLike,
} from "../../lib/ai/services/gemini-client.service";

const TEST_KEY = "AIzaTestFakeGeminiKeyDoNotUse123456";

function makeSdkTextResponse(params: {
  text?: string;
  finishReason?: string;
  modelVersion?: string;
  functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }>;
  parts?: Array<Record<string, unknown>>;
}) {
  return {
    text: params.text,
    modelVersion: params.modelVersion ?? "gemini-4-hydrogen",
    functionCalls: params.functionCalls,
    candidates: [
      {
        finishReason: params.finishReason ?? "STOP",
        content: {
          parts:
            params.parts ??
            (params.text !== undefined ? [{ text: params.text }] : []),
        },
      },
    ],
    usageMetadata: {
      promptTokenCount: 10,
      candidatesTokenCount: 20,
      totalTokenCount: 30,
    },
  } as unknown as Awaited<ReturnType<GenAIClientLike["models"]["generateContent"]>>;
}

describe("GeminiClientService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("handles successful text, structured JSON, multimodal, and function-calling requests", async () => {
    const generateContent = vi
      .fn()
      .mockResolvedValueOnce(
        makeSdkTextResponse({
          text: JSON.stringify({ herdCount: 5, riskLevel: "HIGH" }),
        }),
      )
      .mockResolvedValueOnce(
        makeSdkTextResponse({
          parts: [
            {
              functionCall: {
                id: "call-1",
                name: "get_nearby_villages",
                args: { radiusKm: 5 },
              },
              thoughtSignature: "sig-xyz",
            },
          ],
          finishReason: "STOP",
        }),
      );

    const client = new GeminiClientService({
      envOverrides: {
        GEMINI_API_KEY: TEST_KEY,
        GEMINI_MODEL: "gemini-4-hydrogen",
      },
      disableJitter: true,
      sleep: async () => {},
      clientFactory: () => ({
        models: {
          generateContent,
          get: vi.fn(),
        },
      }),
    });

    const OutputSchema = z.object({
      herdCount: z.number().int(),
      riskLevel: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    });

    const structuredRes = await client.generateStructured({
      systemInstruction: "Analyze sighting",
      contents: [
        { kind: "text", text: "Count elephants" },
        { kind: "inlineData", mimeType: "image/jpeg", dataBase64: "AQID" },
        { kind: "fileUri", mimeType: "audio/mp3", fileUri: "https://example.com/audio.mp3" },
      ],
      schema: OutputSchema,
    });

    expect(structuredRes.success).toBe(true);
    expect(structuredRes.status).toBe("COMPLETED");
    expect(structuredRes.error).toBeNull();
    expect(structuredRes.data).toEqual({ herdCount: 5, riskLevel: "HIGH" });
    expect(structuredRes.model).toBe("gemini-4-hydrogen");
    expect(structuredRes.processingTime).toBeGreaterThanOrEqual(0);
    expect(structuredRes.requestId).toBeTruthy();

    const firstCallArgs = generateContent.mock.calls[0]?.[0];
    expect(firstCallArgs.config.responseMimeType).toBe("application/json");
    expect(firstCallArgs.contents[0].parts).toHaveLength(3);

    const toolRes = await client.generate({
      contents: "Check villages near incident",
      tools: [
        {
          name: "get_nearby_villages",
          description: "List nearby villages",
          parametersJsonSchema: { type: "object" },
        },
      ],
    });

    expect(toolRes.success).toBe(true);
    expect(toolRes.data?.finishReason).toBe("TOOL_CALLS");
    expect(toolRes.data?.toolCalls).toEqual([
      {
        callId: "call-1",
        name: "get_nearby_villages",
        arguments: { radiusKm: 5 },
        thoughtSignature: "sig-xyz",
      },
    ]);
  });

  it("handles missing or invalid API keys without retrying and without leaking secrets", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const unconfiguredClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: "" },
    });
    const missingRes = await unconfiguredClient.generate({ contents: "hello" });
    expect(missingRes.success).toBe(false);
    expect(missingRes.status).toBe("FAILED");
    expect(missingRes.error?.code).toBe("GEMINI_NOT_CONFIGURED");
    expect(missingRes.error?.retryable).toBe(false);

    if (prevKey !== undefined) {
      process.env.GEMINI_API_KEY = prevKey;
    }

    const generateContent = vi.fn().mockRejectedValue(
      new ApiError({
        status: 401,
        message: `API key not valid: ${TEST_KEY}`,
      }),
    );

    const invalidKeyClient = new GeminiClientService({
      envOverrides: {
        GEMINI_API_KEY: TEST_KEY,
        GEMINI_MAX_RETRIES: "3",
      },
      disableJitter: true,
      sleep: async () => {},
      clientFactory: () => ({
        models: {
          generateContent,
          get: vi.fn(),
        },
      }),
    });

    const invalidRes = await invalidKeyClient.generate({ contents: "hello" });
    expect(invalidRes.success).toBe(false);
    expect(invalidRes.status).toBe("FAILED");
    expect(invalidRes.error?.code).toBe("INVALID_API_KEY");
    expect(invalidRes.error?.retryable).toBe(false);
    expect(invalidRes.error?.message).not.toContain(TEST_KEY);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("handles request timeouts, aborts, and retries up to configured limit", async () => {
    const sleepMock = vi.fn(async () => {});
    const generateContent = vi.fn().mockImplementation(
      ({ config }: { config?: { abortSignal?: AbortSignal } }) =>
        new Promise((_resolve, reject) => {
          config?.abortSignal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    );

    const client = new GeminiClientService({
      envOverrides: {
        GEMINI_API_KEY: TEST_KEY,
        GEMINI_TIMEOUT_MS: "500",
        GEMINI_MAX_RETRIES: "2",
        GEMINI_RETRY_BASE_DELAY_MS: "10",
      },
      disableJitter: true,
      sleep: sleepMock,
      clientFactory: () => ({
        models: {
          generateContent,
          get: vi.fn(),
        },
      }),
    });

    const res = await client.generate({
      contents: "slow call",
      timeoutMs: 25,
    });

    expect(res.success).toBe(false);
    expect(res.status).toBe("FAILED");
    expect(res.error?.code).toBe("TIMEOUT");
    expect(res.error?.retryable).toBe(true);
    expect(generateContent).toHaveBeenCalledTimes(3);
    expect(sleepMock).toHaveBeenCalledTimes(2);
  });

  it("handles rate limits (429) with bounded retries and recovers on success", async () => {
    const sleepMock = vi.fn(async () => {});
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({ status: 429, message: "RESOURCE_EXHAUSTED: rate limit" }),
      )
      .mockRejectedValueOnce(
        new ApiError({ status: 429, message: "Too many requests" }),
      )
      .mockResolvedValueOnce(makeSdkTextResponse({ text: "Recovered OK" }));

    const client = new GeminiClientService({
      envOverrides: {
        GEMINI_API_KEY: TEST_KEY,
        GEMINI_MAX_RETRIES: "2",
        GEMINI_RETRY_BASE_DELAY_MS: "20",
        GEMINI_RETRY_MAX_DELAY_MS: "100",
      },
      disableJitter: true,
      sleep: sleepMock,
      clientFactory: () => ({
        models: {
          generateContent,
          get: vi.fn(),
        },
      }),
    });

    const res = await client.generate({ contents: "test rate limit recovery" });
    expect(res.success).toBe(true);
    expect(res.data?.text).toBe("Recovered OK");
    expect(res.data?.attempts).toBe(3);
    expect(sleepMock).toHaveBeenNthCalledWith(1, 20, undefined);
    expect(sleepMock).toHaveBeenNthCalledWith(2, 40, undefined);

    // Exhausting retries returns RATE_LIMITED failure
    const exhaustedClient = new GeminiClientService({
      envOverrides: {
        GEMINI_API_KEY: TEST_KEY,
        GEMINI_MAX_RETRIES: "1",
        GEMINI_RETRY_BASE_DELAY_MS: "10",
      },
      disableJitter: true,
      sleep: async () => {},
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockRejectedValue(
            new ApiError({ status: 429, message: "RESOURCE_EXHAUSTED" }),
          ),
          get: vi.fn(),
        },
      }),
    });

    const failedRateLimit = await exhaustedClient.generate({ contents: "still limited" });
    expect(failedRateLimit.success).toBe(false);
    expect(failedRateLimit.error?.code).toBe("RATE_LIMITED");
    expect(failedRateLimit.error?.retryable).toBe(true);
  });

  it("rejects malformed JSON, schema violations, safety blocks, and unavailable models", async () => {
    const Schema = z.object({ count: z.number().int().min(1) });

    // 1. Non-JSON text
    const badJsonClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY },
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockResolvedValue(
            makeSdkTextResponse({ text: "not valid json {" }),
          ),
          get: vi.fn(),
        },
      }),
    });
    const badJsonRes = await badJsonClient.generateStructured({
      contents: "extract",
      schema: Schema,
    });
    expect(badJsonRes.success).toBe(false);
    expect(badJsonRes.status).toBe("FAILED");
    expect(badJsonRes.error?.code).toBe("MALFORMED_RESPONSE");

    // 2. Valid JSON violating Zod schema
    const schemaFailClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY },
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockResolvedValue(
            makeSdkTextResponse({ text: JSON.stringify({ count: -3 }) }),
          ),
          get: vi.fn(),
        },
      }),
    });
    const schemaFailRes = await schemaFailClient.generateStructured({
      contents: "extract",
      schema: Schema,
    });
    expect(schemaFailRes.success).toBe(false);
    expect(schemaFailRes.error?.code).toBe("MALFORMED_RESPONSE");

    // 3. Safety block -> REQUIRES_REVIEW + SAFETY_BLOCKED
    const safetyClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY },
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockResolvedValue(
            makeSdkTextResponse({ text: undefined, finishReason: "SAFETY" }),
          ),
          get: vi.fn(),
        },
      }),
    });
    const safetyRes = await safetyClient.generate({ contents: "test" });
    expect(safetyRes.success).toBe(false);
    expect(safetyRes.status).toBe("REQUIRES_REVIEW");
    expect(safetyRes.error?.code).toBe("SAFETY_BLOCKED");

    // 4. Unavailable model (404) -> MODEL_UNAVAILABLE, no retries
    const getModelFail = vi.fn().mockRejectedValue(
      new ApiError({ status: 404, message: "Model models/missing-model is not found" }),
    );
    const unavailableClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "3" },
      sleep: async () => {},
      clientFactory: () => ({
        models: {
          generateContent: getModelFail,
          get: vi.fn(),
        },
      }),
    });
    const modelErrRes = await unavailableClient.generate({
      model: "missing-model",
      contents: "hi",
    });
    expect(modelErrRes.success).toBe(false);
    expect(modelErrRes.error?.code).toBe("MODEL_UNAVAILABLE");
    expect(getModelFail).toHaveBeenCalledTimes(1);
  });

  it("retries transient 503 errors with bounded retries and verifies health check without exposing secrets", async () => {
    const sleepMock = vi.fn(async () => {});
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ status: 503, message: "Service unavailable" }))
      .mockResolvedValueOnce(makeSdkTextResponse({ text: "ok" }));

    const modelsGet = vi.fn().mockResolvedValue({
      name: "models/gemini-4-hydrogen",
    });

    const client = new GeminiClientService({
      envOverrides: {
        GEMINI_API_KEY: TEST_KEY,
        GEMINI_MAX_RETRIES: "2",
        GEMINI_RETRY_BASE_DELAY_MS: "15",
      },
      disableJitter: true,
      sleep: sleepMock,
      clientFactory: () => ({
        models: {
          generateContent,
          get: modelsGet,
        },
      }),
    });

    const retryRes = await client.generate({ contents: "ping" });
    expect(retryRes.success).toBe(true);
    expect(retryRes.data?.attempts).toBe(2);
    expect(sleepMock).toHaveBeenCalledTimes(1);

    const health = await client.checkHealth();
    expect(health.success).toBe(true);
    expect(health.status).toBe("COMPLETED");
    expect(health.data?.configured).toBe(true);
    expect(health.data?.reachable).toBe(true);
    expect(health.data?.healthStatus).toBe("healthy");
    expect(health.data?.model).toBe("gemini-4-hydrogen");
    expect(JSON.stringify(health)).not.toContain(TEST_KEY);
  });
});
