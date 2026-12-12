import type { Logger } from "pino";
import { createLogger } from "@/src/config/logger";
import { classifyGeminiError } from "../errors";
import type { SightingVoiceAnalysisPipeline } from "../evidence/audio-analysis-pipeline";
import type { SightingImageAnalysisPipeline } from "../evidence/image-analysis-pipeline";
import type { AICommanderService } from "../services/ai-commander.service";
import type { AIPlanningService } from "../services/ai-planning.service";
import type { DuplicateDetectionService } from "../services/duplicate-detection.service";
import type { ImageIntelligenceService } from "../services/image-intelligence.service";
import type { IncidentCorrelationService } from "../services/incident-correlation.service";
import type { IncidentSummarizationService } from "../services/incident-summarization.service";
import type { SituationBriefingService } from "../services/situation-briefing.service";
import type { StructuredExtractionService } from "../services/structured-extraction.service";
import type { UnifiedIntelligenceService } from "../services/unified-extraction.service";
import type { VoiceIntelligenceService } from "../services/voice-intelligence.service";
import type { AIResponse } from "../types";
import type { AIJobQueuePort, AIJobRecord } from "./ai-job.types";

export interface AIWorkerServices {
  imageIntelligence: ImageIntelligenceService;
  sightingImagePipeline?: SightingImageAnalysisPipeline;
  voiceIntelligence: VoiceIntelligenceService;
  sightingVoicePipeline?: SightingVoiceAnalysisPipeline;
  structuredExtraction: StructuredExtractionService;
  unifiedIntelligence?: UnifiedIntelligenceService;
  duplicateDetection: DuplicateDetectionService;
  incidentCorrelation: IncidentCorrelationService;
  incidentSummarization: IncidentSummarizationService;
  aiCommander: AICommanderService;
  aiPlanning: AIPlanningService;
  situationBriefing: SituationBriefingService;
}

/**
 * Background worker that consumes jobs from `AIJobQueuePort` and dispatches them
 * to the appropriate Member 4 AI service while preserving processing status transitions.
 */
export class AIJobWorker {
  private readonly logger: Logger;
  private timer: ReturnType<typeof setInterval> | null = null;
  private polling = false;

  constructor(
    private readonly queue: AIJobQueuePort,
    private readonly services: AIWorkerServices,
    logger?: Logger,
  ) {
    this.logger = (logger ?? createLogger()).child({ component: "ai-job-worker" });
  }

  private async executeJob(job: AIJobRecord): Promise<AIResponse<unknown>> {
    const ctx = { ...job.context, requestId: job.requestId };
    switch (job.jobType) {
      case "IMAGE_INTELLIGENCE":
        return this.services.imageIntelligence.analyzeImage(
          job.payload as Parameters<ImageIntelligenceService["analyzeImage"]>[0],
          ctx,
        );
      case "SIGHTING_IMAGE_PIPELINE": {
        if (!this.services.sightingImagePipeline) {
          throw new Error("SightingImageAnalysisPipeline is not wired on AIJobWorker.");
        }
        const p = job.payload as {
          evidenceId: string;
          reporterNotes?: string;
          observedAt?: string;
        };
        return this.services.sightingImagePipeline.runAnalysisForEvidence(
          p.evidenceId,
          {
            reporterNotes: p.reporterNotes,
            observedAt: p.observedAt,
            context: ctx,
          },
        );
      }
      case "VOICE_INTELLIGENCE":
        return this.services.voiceIntelligence.analyzeVoice(
          job.payload as Parameters<VoiceIntelligenceService["analyzeVoice"]>[0],
          ctx,
        );
      case "SIGHTING_VOICE_PIPELINE": {
        if (!this.services.sightingVoicePipeline) {
          throw new Error("SightingVoiceAnalysisPipeline is not wired on AIJobWorker.");
        }
        const p = job.payload as {
          evidenceId: string;
          expectedLanguageHint?: string;
          locationContext?: string;
        };
        return this.services.sightingVoicePipeline.runAnalysisForEvidence(
          p.evidenceId,
          {
            expectedLanguageHint: p.expectedLanguageHint,
            locationContext: p.locationContext,
            context: ctx,
          },
        );
      }
      case "STRUCTURED_EXTRACTION":
        return this.services.structuredExtraction.extract(
          job.payload as Parameters<StructuredExtractionService["extract"]>[0],
          ctx,
        );
      case "UNIFIED_EXTRACTION":
        if (!this.services.unifiedIntelligence) {
          throw new Error("UnifiedIntelligenceService is not wired on AIJobWorker.");
        }
        return this.services.unifiedIntelligence.extract(
          job.payload as Parameters<UnifiedIntelligenceService["extract"]>[0],
          ctx,
        );
      case "DUPLICATE_DETECTION":
        return this.services.duplicateDetection.detectDuplicates(
          job.payload as Parameters<DuplicateDetectionService["detectDuplicates"]>[0],
          ctx,
        );
      case "INCIDENT_CORRELATION":
        return this.services.incidentCorrelation.correlate(
          job.payload as Parameters<IncidentCorrelationService["correlate"]>[0],
          ctx,
        );
      case "INCIDENT_SUMMARIZATION":
        return this.services.incidentSummarization.summarize(
          job.payload as Parameters<IncidentSummarizationService["summarize"]>[0],
          ctx,
        );
      case "AI_COMMANDER":
        return this.services.aiCommander.evaluateEvent(job.payload, ctx);
      case "AI_PLANNING":
        return this.services.aiPlanning.generatePlan(
          job.payload as Parameters<AIPlanningService["generatePlan"]>[0],
          ctx,
        );
      case "SITUATION_BRIEFING":
        return this.services.situationBriefing.generateBriefing(
          job.payload as Parameters<SituationBriefingService["generateBriefing"]>[0],
          ctx,
        );
    }
  }

  async processNextJob(): Promise<AIJobRecord | null> {
    const job = await this.queue.dequeue();
    if (!job) return null;

    try {
      const result = await this.executeJob(job);
      if (result.success) {
        return await this.queue.markSucceeded(job.jobId, result);
      }

      const errorDetail = result.error ?? {
        code: "UPSTREAM_ERROR" as const,
        message: "AI job execution failed.",
        retryable: false,
      };
      const outcome = await this.queue.markFailed(
        job.jobId,
        errorDetail,
        errorDetail.retryable,
      );
      return outcome.job;
    } catch (err) {
      const classified = classifyGeminiError(err);
      const outcome = await this.queue.markFailed(
        job.jobId,
        classified.toDetail(),
        classified.retryable,
      );
      return outcome.job;
    }
  }

  async drainQueue(maxJobs = 50): Promise<AIJobRecord[]> {
    const processed: AIJobRecord[] = [];
    for (let i = 0; i < maxJobs; i += 1) {
      const job = await this.processNextJob();
      if (!job) break;
      processed.push(job);
    }
    return processed;
  }

  start(pollIntervalMs = 1500): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.polling) return;
      this.polling = true;
      void this.processNextJob()
        .catch((err) => {
          this.logger.warn(
            { err: err instanceof Error ? err.message : String(err) },
            "AI background worker poll error",
          );
        })
        .finally(() => {
          this.polling = false;
        });
    }, pollIntervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

