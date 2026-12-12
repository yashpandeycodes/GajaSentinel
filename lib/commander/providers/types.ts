/**
 * Provider-independent AI model abstraction.
 *
 * Future adapters (e.g., Google Gemini) must implement `AIProvider` without
 * leaking provider-specific SDK types into the Commander core.
 */

export type JsonSchemaObject = Record<string, unknown>;

export interface ProviderToolDefinition {
  name: string;
  description: string;
  parametersSchema: JsonSchemaObject;
}

export interface ProviderToolCall {
  callId: string;
  name: string;
  arguments: Record<string, unknown>;
  /**
   * Optional opaque metadata preserved across multi-turn tool-calling rounds
   * (e.g., provider thought/reasoning signatures).
   */
  providerMetadata?: Record<string, unknown>;
}

export interface ProviderToolResult {
  callId: string;
  name: string;
  output: unknown;
  isError?: boolean;
}

export type ProviderMessage =
  | {
      role: "user";
      content: string;
    }
  | {
      role: "assistant";
      content?: string;
      toolCalls?: ProviderToolCall[];
    }
  | {
      role: "tool";
      toolResults: ProviderToolResult[];
    };

export interface ProviderGenerateRequest {
  systemInstruction: string;
  messages: ProviderMessage[];
  tools?: ProviderToolDefinition[];
  /**
   * Optional JSON Schema constraining the final assistant output
   * for structured recommendations or summaries.
   */
  responseSchema?: JsonSchemaObject;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface ProviderTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface ProviderResponse {
  text?: string;
  structuredOutput?: unknown;
  toolCalls: ProviderToolCall[];
  finishReason: "STOP" | "TOOL_CALLS" | "MAX_TOKENS" | "SAFETY" | "ERROR";
  usage?: ProviderTokenUsage;
  modelId: string;
}

export interface AIProvider {
  readonly providerName: string;
  generate(request: ProviderGenerateRequest): Promise<ProviderResponse>;
}
