import { GeminiClientService } from "@/lib/ai/services/gemini-client.service";
import type {
  GeminiConversationMessage,
  GeminiToolDeclaration,
} from "@/lib/ai/types";
import { getValidatedGeminiConfig, type GeminiConfig } from "../config";
import type {
  AIProvider,
  ProviderGenerateRequest,
  ProviderMessage,
  ProviderResponse,
  ProviderToolDefinition,
} from "./types";

function assertServerSide(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "GeminiProvider is server-side only and must not be used in client code.",
    );
  }
}

function toGeminiToolDeclarations(
  tools: ProviderToolDefinition[] | undefined,
): GeminiToolDeclaration[] | undefined {
  if (!tools || tools.length === 0) {
    return undefined;
  }

  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parametersJsonSchema: tool.parametersSchema,
  }));
}

function toConversationMessages(
  messages: ProviderMessage[],
): GeminiConversationMessage[] {
  return messages.map((msg): GeminiConversationMessage => {
    if (msg.role === "user") {
      return {
        role: "user",
        parts: [{ kind: "text", text: msg.content }],
      };
    }

    if (msg.role === "assistant") {
      return {
        role: "model",
        text: msg.content,
        toolCalls: msg.toolCalls?.map((tc) => ({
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
      toolResponses: msg.toolResults.map((tr) => ({
        callId: tr.callId,
        name: tr.name,
        output: tr.output,
        isError: tr.isError,
      })),
    };
  });
}

export class GeminiProvider implements AIProvider {
  readonly providerName = "gemini";
  private readonly geminiClient: GeminiClientService;
  private readonly model: string;

  constructor(configOverride?: Partial<GeminiConfig>) {
    assertServerSide();
    const validated =
      configOverride?.apiKey && configOverride?.model
        ? { apiKey: configOverride.apiKey, model: configOverride.model }
        : getValidatedGeminiConfig();

    this.model = configOverride?.model ?? validated.model;
    this.geminiClient = new GeminiClientService({
      envOverrides: {
        GEMINI_API_KEY: configOverride?.apiKey ?? validated.apiKey,
        GEMINI_MODEL: this.model,
      },
    });
  }

  async generate(request: ProviderGenerateRequest): Promise<ProviderResponse> {
    const response = await this.geminiClient.generate({
      model: this.model,
      systemInstruction: request.systemInstruction,
      contents: toConversationMessages(request.messages),
      tools: toGeminiToolDeclarations(request.tools),
      responseJsonSchema: request.responseSchema,
      temperature: request.temperature,
      maxOutputTokens: request.maxOutputTokens,
    });

    if (!response.success || !response.data) {
      if (response.error?.code === "SAFETY_BLOCKED") {
        return {
          toolCalls: [],
          finishReason: "SAFETY",
          modelId: response.model,
        };
      }
      throw new Error(
        `Gemini API request failed (${this.model}): ${response.error?.message ?? "Unknown Gemini API error"}`,
      );
    }

    const data = response.data;
    return {
      text: data.text,
      structuredOutput: data.parsedJson,
      toolCalls: data.toolCalls.map((tc) => ({
        callId: tc.callId,
        name: tc.name,
        arguments: tc.arguments,
        ...(tc.thoughtSignature
          ? { providerMetadata: { thoughtSignature: tc.thoughtSignature } }
          : {}),
      })),
      finishReason: data.finishReason,
      usage: data.usage,
      modelId: data.modelId,
    };
  }
}

export function createGeminiProvider(
  configOverride?: Partial<GeminiConfig>,
): AIProvider {
  return new GeminiProvider(configOverride);
}
