import { z } from "zod";
import {
  AIPlanningInputSchema,
  DuplicateDetectionInputSchema,
  ImageIntelligenceInputSchema,
  IncidentCorrelationInputSchema,
  IncidentSummarizationInputSchema,
  SituationBriefingInputSchema,
  StructuredExtractionInputSchema,
  VoiceIntelligenceInputSchema,
} from "../schemas/intelligence.schemas";
import { UnifiedExtractionInputSchema } from "../schemas/unified-extraction.schemas";
import type {
  AIErrorDetail,
  AIProcessingStatus,
  AIResponse,
  AIServiceRequestContext,
} from "../types";

export const AIJobTypeSchema = z.enum([
  "IMAGE_INTELLIGENCE",
  "SIGHTING_IMAGE_PIPELINE",
  "VOICE_INTELLIGENCE",
  "SIGHTING_VOICE_PIPELINE",
  "STRUCTURED_EXTRACTION",
  "UNIFIED_EXTRACTION",
  "DUPLICATE_DETECTION",
  "INCIDENT_CORRELATION",
  "INCIDENT_SUMMARIZATION",
  "AI_COMMANDER",
  "AI_PLANNING",
  "SITUATION_BRIEFING",
]);
export type AIJobType = z.infer<typeof AIJobTypeSchema>;

export const EnqueueAIJobInputSchema = z.discriminatedUnion("jobType", [
  z.object({
    jobType: z.literal("IMAGE_INTELLIGENCE"),
    payload: ImageIntelligenceInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("SIGHTING_IMAGE_PIPELINE"),
    payload: z.object({
      evidenceId: z.string().trim().min(1),
      reporterNotes: z.string().trim().max(2000).optional(),
      observedAt: z.string().datetime({ offset: true }).optional(),
    }),
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("VOICE_INTELLIGENCE"),
    payload: VoiceIntelligenceInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("SIGHTING_VOICE_PIPELINE"),
    payload: z.object({
      evidenceId: z.string().trim().min(1),
      expectedLanguageHint: z.string().trim().max(50).optional(),
      locationContext: z.string().trim().max(200).optional(),
    }),
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("STRUCTURED_EXTRACTION"),
    payload: StructuredExtractionInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("UNIFIED_EXTRACTION"),
    payload: UnifiedExtractionInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("DUPLICATE_DETECTION"),
    payload: DuplicateDetectionInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("INCIDENT_CORRELATION"),
    payload: IncidentCorrelationInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("INCIDENT_SUMMARIZATION"),
    payload: IncidentSummarizationInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("AI_COMMANDER"),
    payload: z.record(z.string(), z.unknown()),
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("AI_PLANNING"),
    payload: AIPlanningInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    jobType: z.literal("SITUATION_BRIEFING"),
    payload: SituationBriefingInputSchema,
    dedupeKey: z.string().trim().min(1).max(200).optional(),
    maxAttempts: z.number().int().min(1).max(10).optional(),
  }),
]);

export type EnqueueAIJobInput = z.infer<typeof EnqueueAIJobInputSchema>;

export interface AIJobRecord {
  jobId: string;
  requestId: string;
  jobType: AIJobType;
  status: AIProcessingStatus;
  payload: Record<string, unknown>;
  context?: AIServiceRequestContext;
  attempts: number;
  maxAttempts: number;
  result?: AIResponse<unknown>;
  error?: AIErrorDetail;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface AIJobQueueStats {
  backend: "redis" | "memory";
  pendingCount: number;
  deadLetterCount: number;
}

export interface AIJobQueuePort {
  enqueue(
    input: EnqueueAIJobInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<AIJobRecord>>;
  getJobStatus(jobId: string): Promise<AIResponse<AIJobRecord>>;
  dequeue(): Promise<AIJobRecord | null>;
  markSucceeded(jobId: string, result: AIResponse<unknown>): Promise<AIJobRecord | null>;
  markFailed(
    jobId: string,
    error: AIErrorDetail,
    retryable: boolean,
  ): Promise<{ job: AIJobRecord | null; requeued: boolean }>;
  getStats(): Promise<AIJobQueueStats>;
}

