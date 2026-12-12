import type { JsonSchemaObject, ProviderTokenUsage } from "@/lib/commander/providers/types";

/**
 * Processing lifecycle statuses aligned with Prisma `AIAnalysisStatus`.
 */
export type AIProcessingStatus =
  | "QUEUED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "REQUIRES_REVIEW";

export type AIOperationType =
  | "HEALTH_CHECK"
  | "GEMINI_GENERATE"
  | "IMAGE_INTELLIGENCE"
  | "VOICE_INTELLIGENCE"
  | "STRUCTURED_EXTRACTION"
  | "DUPLICATE_DETECTION"
  | "INCIDENT_CORRELATION"
  | "INCIDENT_SUMMARIZATION"
  | "AI_COMMANDER"
  | "AI_PLANNING"
  | "SITUATION_BRIEFING";

export type AIErrorCode =
  | "GEMINI_NOT_CONFIGURED"
  | "INVALID_API_KEY"
  | "RATE_LIMITED"
  | "QUOTA_EXCEEDED"
  | "MODEL_UNAVAILABLE"
  | "TIMEOUT"
  | "MALFORMED_RESPONSE"
  | "SAFETY_BLOCKED"
  | "VALIDATION_ERROR"
  | "UPSTREAM_ERROR"
  | "QUEUE_UNAVAILABLE"
  | "UNAUTHORIZED"
  | "INTERNAL_ERROR";

export interface AIErrorDetail {
  code: AIErrorCode;
  message: string;
  retryable: boolean;
  statusCode?: number;
  details?: unknown;
}

/**
 * Standard shared response envelope returned by every AI operation in GAJASENTINEL.
 */
export interface AIResponse<T = unknown> {
  success: boolean;
  status: AIProcessingStatus;
  data: T | null;
  error: AIErrorDetail | null;
  model: string;
  processingTime: number;
  requestId: string;
}

export type MultimodalPartInput =
  | {
      kind: "text";
      text: string;
    }
  | {
      kind: "inlineData";
      mimeType: string;
      /** Base64-encoded media payload (without data URI prefix). */
      dataBase64: string;
    }
  | {
      kind: "fileUri";
      mimeType: string;
      fileUri: string;
    };

export interface GeminiToolDeclaration {
  name: string;
  description: string;
  parametersJsonSchema: JsonSchemaObject;
}

export interface GeminiToolCallOutput {
  callId: string;
  name: string;
  arguments: Record<string, unknown>;
  thoughtSignature?: string;
}

export interface GeminiToolResponseInput {
  callId: string;
  name: string;
  output: unknown;
  isError?: boolean;
}

export type GeminiConversationMessage =
  | {
      role: "user";
      parts: MultimodalPartInput[];
    }
  | {
      role: "model";
      text?: string;
      toolCalls?: GeminiToolCallOutput[];
    }
  | {
      role: "tool";
      toolResponses: GeminiToolResponseInput[];
    };

export interface GeminiGenerateOptions {
  requestId?: string;
  model?: string;
  systemInstruction?: string;
  contents: string | MultimodalPartInput[] | GeminiConversationMessage[];
  responseJsonSchema?: JsonSchemaObject;
  tools?: GeminiToolDeclaration[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  abortSignal?: AbortSignal;
}

export interface GeminiGenerationResult {
  text?: string;
  parsedJson?: unknown;
  toolCalls: GeminiToolCallOutput[];
  finishReason: "STOP" | "TOOL_CALLS" | "MAX_TOKENS" | "SAFETY" | "ERROR";
  usage?: ProviderTokenUsage;
  modelId: string;
  attempts: number;
}

export interface AIServiceRequestContext {
  requestId?: string;
  actorUserId?: string;
  actorRole?: string;
  reportId?: string;
  incidentId?: string;
  divisionId?: string;
  modelOverride?: string;
}

