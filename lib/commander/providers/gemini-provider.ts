import {
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import { getValidatedGeminiConfig, type GeminiConfig } from "../config";
import type {
  AIProvider,
  ProviderGenerateRequest,
  ProviderMessage,
  ProviderResponse,
  ProviderToolCall,
  ProviderToolDefinition,
} from "./types";

function assertServerSide(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "GeminiProvider is server-side only and must not be used in client code.",
    );
  }
}

function toGeminiFunctionDeclarations(
  tools: ProviderToolDefinition[] | undefined,
): FunctionDeclaration[] | undefined {
  if (!tools || tools.length === 0) {
    return undefined;
  }

  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parametersJsonSchema: tool.parametersSchema,
  }));
}

function toGeminiContents(messages: ProviderMessage[]): Content[] {
  return messages.map((msg): Content => {
    if (msg.role === "user") {
      return {
        role: "user",
        parts: [{ text: msg.content }],
      };
    }

    if (msg.role === "assistant") {
      const parts: Part[] = [];
      if (msg.content) {
        parts.push({ text: msg.content });
      }
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        for (const tc of msg.toolCalls) {
          const thoughtSignature = tc.providerMetadata?.thoughtSignature;
          parts.push({
            functionCall: {
              id: tc.callId,
              name: tc.name,
              args: tc.arguments,
            },
            ...(typeof thoughtSignature === "string"
              ? { thoughtSignature }
              : {}),
          });
        }
      }
      return {
        role: "model",
        parts,
      };
    }

    return {
      role: "user",
      parts: msg.toolResults.map(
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

function mapFinishReason(
  toolCallsCount: number,
  rawReason: string | undefined,
): ProviderResponse["finishReason"] {
  if (toolCallsCount > 0) {
    return "TOOL_CALLS";
  }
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

export class GeminiProvider implements AIProvider {
  readonly providerName = "gemini";
  private readonly client: GoogleGenAI;
  private readonly model: string;

  constructor(configOverride?: Partial<GeminiConfig>) {
    assertServerSide();
    const validated =
      configOverride?.apiKey && configOverride?.model
        ? { apiKey: configOverride.apiKey, model: configOverride.model }
        : getValidatedGeminiConfig();

    this.model = configOverride?.model ?? validated.model;
    this.client = new GoogleGenAI({
      apiKey: configOverride?.apiKey ?? validated.apiKey,
    });
  }

  async generate(request: ProviderGenerateRequest): Promise<ProviderResponse> {
    const functionDeclarations = toGeminiFunctionDeclarations(request.tools);

    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: toGeminiContents(request.messages),
        config: {
          systemInstruction: request.systemInstruction,
          temperature: request.temperature,
          maxOutputTokens: request.maxOutputTokens,
          ...(functionDeclarations
            ? { tools: [{ functionDeclarations }] }
            : {}),
          ...(request.responseSchema
            ? {
                responseMimeType: "application/json",
                responseJsonSchema: request.responseSchema,
              }
            : {}),
        },
      });

      const candidateParts = response.candidates?.[0]?.content?.parts ?? [];
      const partsWithCalls = candidateParts.filter(
        (part) => part.functionCall !== undefined,
      );

      const toolCalls: ProviderToolCall[] =
        partsWithCalls.length > 0
          ? partsWithCalls.map((part, index) => {
              const fc = part.functionCall!;
              return {
                callId: fc.id ?? `gemini-call-${Date.now()}-${index}`,
                name: fc.name ?? "",
                arguments: (fc.args as Record<string, unknown> | undefined) ?? {},
                ...(part.thoughtSignature
                  ? { providerMetadata: { thoughtSignature: part.thoughtSignature } }
                  : {}),
              };
            })
          : (response.functionCalls ?? []).map((fc, index) => ({
              callId: fc.id ?? `gemini-call-${Date.now()}-${index}`,
              name: fc.name ?? "",
              arguments: (fc.args as Record<string, unknown> | undefined) ?? {},
            }));

      const text = response.text;
      let structuredOutput: unknown = undefined;
      if (request.responseSchema && toolCalls.length === 0 && text) {
        try {
          structuredOutput = JSON.parse(text);
        } catch {
          structuredOutput = undefined;
        }
      }

      const candidateFinishReason = response.candidates?.[0]?.finishReason;
      const finishReason = mapFinishReason(
        toolCalls.length,
        candidateFinishReason ? String(candidateFinishReason) : undefined,
      );

      return {
        text,
        structuredOutput,
        toolCalls,
        finishReason,
        usage: response.usageMetadata
          ? {
              inputTokens: response.usageMetadata.promptTokenCount,
              outputTokens: response.usageMetadata.candidatesTokenCount,
              totalTokens: response.usageMetadata.totalTokenCount,
            }
          : undefined,
        modelId: response.modelVersion ?? this.model,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown Gemini API error";
      throw new Error(`Gemini API request failed (${this.model}): ${message}`);
    }
  }
}

export function createGeminiProvider(
  configOverride?: Partial<GeminiConfig>,
): AIProvider {
  return new GeminiProvider(configOverride);
}
