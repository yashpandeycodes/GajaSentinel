import crypto from "node:crypto";
import { loadAIConfig } from "../config";
import { classifyGeminiError } from "../errors";
import type { AIAnalysisStorePort } from "../ports/ai-store.port";
import { createAIErrorResponse, createAISuccessResponse, generateAIRequestId } from "../response";
import type { HybridDuplicateScreeningOutput } from "../schemas/duplicate-screening.schemas";
import type { VoiceIntelligenceResult } from "../schemas/intelligence.schemas";
import type { DuplicateDetectionService } from "../services/duplicate-detection.service";
import type { VoiceIntelligenceService } from "../services/voice-intelligence.service";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  NoopEvidenceAnalysisNotifier,
  type EvidenceAnalysisNotifier,
} from "./analysis-notifier";
import { storeValidatedAudio, validateUploadedAudio } from "./audio-ingestion";
import type { ImageWorkflowStatus } from "./image-analysis-pipeline";
import { computeAudioFingerprints, type EvidenceHashStorePort } from "./image-hash";
import {
  assertNoClientFilePath,
  InMemoryEvidenceStorageAdapter,
  type EvidenceStoragePort,
  type StoredEvidenceObject,
} from "./image-ingestion";

export type VoiceWorkflowStatus = ImageWorkflowStatus;

export interface SightingVoiceAnalysisRecord {
  evidenceId: string;
  requestId: string;
  reportId?: string;
  divisionId?: string;
  reporterUserId?: string;
  workflowStatus: VoiceWorkflowStatus;
  statusHistory: Array<{ status: VoiceWorkflowStatus; at: string }>;
  storedObject: StoredEvidenceObject;
  hybridDuplicateScreening?: HybridDuplicateScreeningOutput;
  analysis: VoiceIntelligenceResult | null;
  modelName: string;
  processedAt?: string;
  errorMessage?: string;
  requiresHumanVerification: true;
  advisoryOnly: true;
}

export interface SightingVoiceWorkflowStorePort {
  save(record: SightingVoiceAnalysisRecord): Promise<void>;
  getByEvidenceId(evidenceId: string): Promise<SightingVoiceAnalysisRecord | null>;
  listByReportId(reportId: string): Promise<SightingVoiceAnalysisRecord[]>;
}

export class InMemorySightingVoiceWorkflowStore
  implements SightingVoiceWorkflowStorePort
{
  private readonly records = new Map<string, SightingVoiceAnalysisRecord>();

  async save(record: SightingVoiceAnalysisRecord): Promise<void> {
    this.records.set(record.evidenceId, structuredClone(record));
  }

  async getByEvidenceId(
    evidenceId: string,
  ): Promise<SightingVoiceAnalysisRecord | null> {
    const found = this.records.get(evidenceId);
    return found ? structuredClone(found) : null;
  }

  async listByReportId(reportId: string): Promise<SightingVoiceAnalysisRecord[]> {
    return Array.from(this.records.values())
      .filter((r) => r.reportId === reportId)
      .map((r) => structuredClone(r));
  }
}

export interface SightingVoiceUploadInput {
  bytes: Buffer;
  declaredMimeType?: string | null;
  originalFilename?: string | null;
  clientFilePathAttempt?: string | null;
  reportId?: string;
  divisionId?: string;
  expectedLanguageHint?: string;
  locationContext?: string;
}

export interface SightingVoicePipelineDeps {
  storage?: EvidenceStoragePort;
  hashStore?: EvidenceHashStorePort;
  workflowStore?: SightingVoiceWorkflowStorePort;
  analysisStore?: AIAnalysisStorePort;
  voiceIntelligence: VoiceIntelligenceService;
  duplicateDetection?: DuplicateDetectionService;
  notifier?: EvidenceAnalysisNotifier;
}

/**
 * End-to-end Odia & multilingual citizen voice sighting analysis pipeline:
 * UPLOADED -> QUEUED -> ANALYSING -> COMPLETED / FAILED.
 * Preserves original audio and transcript; never blocks submission if Gemini is unavailable.
 */
export class SightingVoiceAnalysisPipeline {
  readonly storage: EvidenceStoragePort;
  readonly workflowStore: SightingVoiceWorkflowStorePort;
  private readonly hashStore?: EvidenceHashStorePort;
  private readonly analysisStore?: AIAnalysisStorePort;
  private readonly voiceIntelligence: VoiceIntelligenceService;
  private readonly duplicateDetection?: DuplicateDetectionService;
  private readonly notifier: EvidenceAnalysisNotifier;

  constructor(deps: SightingVoicePipelineDeps) {
    this.storage = deps.storage ?? new InMemoryEvidenceStorageAdapter();
    this.hashStore = deps.hashStore;
    this.workflowStore =
      deps.workflowStore ?? new InMemorySightingVoiceWorkflowStore();
    this.analysisStore = deps.analysisStore;
    this.voiceIntelligence = deps.voiceIntelligence;
    this.duplicateDetection = deps.duplicateDetection;
    this.notifier = deps.notifier ?? new NoopEvidenceAnalysisNotifier();
  }

  private transition(
    record: SightingVoiceAnalysisRecord,
    nextStatus: VoiceWorkflowStatus,
  ): void {
    record.workflowStatus = nextStatus;
    record.statusHistory.push({
      status: nextStatus,
      at: new Date().toISOString(),
    });
  }

  async ingestAndQueue(
    input: SightingVoiceUploadInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<SightingVoiceAnalysisRecord>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("voice-evid");
    const model = loadAIConfig().multimodalModel;

    try {
      assertNoClientFilePath(input.clientFilePathAttempt);
      const validated = validateUploadedAudio({
        bytes: input.bytes,
        declaredMimeType: input.declaredMimeType,
        originalFilename: input.originalFilename,
      });

      const storedObject = await storeValidatedAudio(this.storage, validated);
      const evidenceId = `vevid-${crypto.randomUUID()}`;
      const audioFp = computeAudioFingerprints(validated.bytes);

      let hybridDuplicateScreening: HybridDuplicateScreeningOutput | undefined;
      if (this.duplicateDetection) {
        const dupRes = await this.duplicateDetection.screenEvidenceHybrid(
          {
            target: {
              evidenceId,
              mediaKind: "audio",
              reportId: input.reportId ?? context?.reportId,
              incidentId: context?.incidentId,
              reporterUserId: context?.actorUserId,
              sha256: audioFp.sha256,
              audioFingerprint: audioFp.audioFingerprint,
              uploadedAt: storedObject.storedAt,
            },
            persistResult: true,
            enableGeminiComparison: false,
          },
          context,
        );
        if (dupRes.success && dupRes.data) {
          hybridDuplicateScreening = dupRes.data;
        }
      }

      if (this.hashStore) {
        await this.hashStore.saveHash({
          evidenceId,
          mediaKind: "audio",
          reportId: input.reportId ?? context?.reportId,
          incidentId: context?.incidentId,
          reporterUserId: context?.actorUserId,
          sha256: audioFp.sha256,
          nearDuplicateHash: audioFp.audioFingerprint,
          uploadedAt: storedObject.storedAt,
          objectKey: storedObject.objectKey,
          createdAt: storedObject.storedAt,
        });
      }

      const record: SightingVoiceAnalysisRecord = {
        evidenceId,
        requestId,
        reportId: input.reportId ?? context?.reportId,
        divisionId: input.divisionId ?? context?.divisionId,
        reporterUserId: context?.actorUserId,
        workflowStatus: "UPLOADED",
        statusHistory: [{ status: "UPLOADED", at: storedObject.storedAt }],
        storedObject,
        ...(hybridDuplicateScreening ? { hybridDuplicateScreening } : {}),
        analysis: null,
        modelName: model,
        requiresHumanVerification: true,
        advisoryOnly: true,
      };

      await this.workflowStore.save(record);
      this.transition(record, "QUEUED");
      await this.workflowStore.save(record);

      return createAISuccessResponse({
        data: structuredClone(record),
        model,
        processingTime: Date.now() - startedAt,
        requestId,
        status: "QUEUED",
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      return createAIErrorResponse<SightingVoiceAnalysisRecord>({
        error: classified.toDetail(),
        model,
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }
  }

  async runAnalysisForEvidence(
    evidenceId: string,
    options?: {
      expectedLanguageHint?: string;
      locationContext?: string;
      context?: AIServiceRequestContext;
    },
  ): Promise<AIResponse<SightingVoiceAnalysisRecord>> {
    const startedAt = Date.now();
    const record = await this.workflowStore.getByEvidenceId(evidenceId);
    const fallbackModel = loadAIConfig().multimodalModel;

    if (!record) {
      return createAIErrorResponse<SightingVoiceAnalysisRecord>({
        error: {
          code: "VALIDATION_ERROR",
          message: `Voice evidence "${evidenceId}" was not found.`,
          retryable: false,
          statusCode: 404,
        },
        model: fallbackModel,
        processingTime: Date.now() - startedAt,
        requestId: generateAIRequestId("voice-run"),
      });
    }

    this.transition(record, "ANALYSING");
    await this.workflowStore.save(record);

    const storedBytes = this.storage.getObjectBytes
      ? await this.storage.getObjectBytes(record.storedObject.objectKey)
      : await this.storage.getImageBytes(record.storedObject.objectKey);

    if (!storedBytes) {
      this.transition(record, "FAILED");
      record.errorMessage = "Original audio recording could not be retrieved from storage.";
      record.processedAt = new Date().toISOString();
      await this.workflowStore.save(record);

      return {
        success: false,
        status: "FAILED",
        data: structuredClone(record),
        error: {
          code: "INTERNAL_ERROR",
          message: record.errorMessage,
          retryable: false,
        },
        model: record.modelName,
        processingTime: Date.now() - startedAt,
        requestId: record.requestId,
      };
    }

    const aiResponse = await this.voiceIntelligence.analyzeVoice(
      {
        reportId: undefined, // pipeline persists unified record with audio metadata below
        audio: {
          mimeType: record.storedObject.mimeType,
          dataBase64: storedBytes.toString("base64"),
        },
        expectedLanguageHint: options?.expectedLanguageHint,
        locationContext: options?.locationContext,
      },
      {
        ...options?.context,
        requestId: record.requestId,
        reportId: undefined,
        divisionId: record.divisionId,
      },
    );

    const processedAt = new Date().toISOString();
    record.modelName = aiResponse.model;
    record.processedAt = processedAt;

    if (aiResponse.success && aiResponse.data) {
      this.transition(record, "COMPLETED");
      record.analysis = aiResponse.data;
      record.errorMessage = undefined;
      await this.workflowStore.save(record);

      if (record.reportId && this.analysisStore) {
        const elephantMentioned =
          aiResponse.data.incidentType !== "no_incident_reported" &&
          aiResponse.data.incidentType !== "unclear" &&
          aiResponse.data.speechDetected;
        await this.analysisStore.saveAnalysis({
          reportId: record.reportId,
          modelName: aiResponse.model,
          status: "REQUIRES_REVIEW",
          elephantDetected: aiResponse.data.speechDetected ? elephantMentioned : null,
          elephantCount: aiResponse.data.reportedCount,
          confidence: aiResponse.data.confidence,
          riskLevel: aiResponse.data.suggestedRiskLevel,
          summary: aiResponse.data.englishOperationalSummary,
          observations: {
            detectedLanguage: aiResponse.data.detectedLanguage,
            speechDetected: aiResponse.data.speechDetected,
            audioQuality: aiResponse.data.audioQuality,
            originalTranscript: aiResponse.data.originalTranscript,
            translatedTranscript: aiResponse.data.translatedTranscript,
            odiaCitizenSummary: aiResponse.data.odiaCitizenSummary,
            nearbyLandmarks: aiResponse.data.nearbyLandmarks,
            movementDirection: aiResponse.data.movementDirection,
            approximateSightingTime: aiResponse.data.approximateSightingTime,
            peopleOrCropsAtRisk: aiResponse.data.peopleOrCropsAtRisk,
            urgencyIndicators: aiResponse.data.urgencyIndicators,
            uncertaintyNotes: aiResponse.data.uncertaintyNotes,
            audioEvidence: {
              evidenceId: record.evidenceId,
              objectKey: record.storedObject.objectKey,
              mimeType: record.storedObject.mimeType,
              sizeBytes: record.storedObject.sizeBytes,
              sha256: record.storedObject.sha256,
            },
          },
          rawResponse: aiResponse.data as unknown as Record<string, unknown>,
          requiresHumanVerification: true,
          completedAt: new Date(processedAt),
        });
      }

      await this.notifier
        .notifyVoiceAnalysisFinished?.({
          requestId: record.requestId,
          evidenceId: record.evidenceId,
          reportId: record.reportId,
          divisionId: record.divisionId,
          reporterUserId: record.reporterUserId,
          workflowStatus: "COMPLETED",
          model: aiResponse.model,
          processedAt,
          detectedLanguage: aiResponse.data.detectedLanguage,
          speechDetected: aiResponse.data.speechDetected,
          requiresHumanVerification: true,
        })
        .catch(() => {});

      return createAISuccessResponse({
        data: structuredClone(record),
        model: aiResponse.model,
        processingTime: Date.now() - startedAt,
        requestId: record.requestId,
        status: "REQUIRES_REVIEW",
      });
    }

    // Failure path: preserve original audio, mark FAILED, notify without blocking report
    this.transition(record, "FAILED");
    record.analysis = null;
    record.errorMessage = aiResponse.error?.message ?? "Gemini voice analysis unavailable.";
    await this.workflowStore.save(record);

    if (record.reportId && this.analysisStore) {
      await this.analysisStore
        .saveAnalysis({
          reportId: record.reportId,
          modelName: aiResponse.model,
          status: "FAILED",
          observations: {
            audioEvidence: {
              evidenceId: record.evidenceId,
              objectKey: record.storedObject.objectKey,
              mimeType: record.storedObject.mimeType,
              sizeBytes: record.storedObject.sizeBytes,
              sha256: record.storedObject.sha256,
            },
          },
          errorMessage: record.errorMessage,
          requiresHumanVerification: true,
          completedAt: new Date(processedAt),
        })
        .catch(() => {});
    }

    await this.notifier
      .notifyVoiceAnalysisFinished?.({
        requestId: record.requestId,
        evidenceId: record.evidenceId,
        reportId: record.reportId,
        divisionId: record.divisionId,
        reporterUserId: record.reporterUserId,
        workflowStatus: "FAILED",
        model: aiResponse.model,
        processedAt,
        requiresHumanVerification: true,
        errorMessage: record.errorMessage,
      })
      .catch(() => {});

    return {
      success: false,
      status: "FAILED",
      data: structuredClone(record),
      error: aiResponse.error,
      model: aiResponse.model,
      processingTime: Date.now() - startedAt,
      requestId: record.requestId,
    };
  }

  async ingestAndAnalyze(
    input: SightingVoiceUploadInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<SightingVoiceAnalysisRecord>> {
    const queued = await this.ingestAndQueue(input, context);
    if (!queued.success || !queued.data) {
      return queued;
    }

    return this.runAnalysisForEvidence(queued.data.evidenceId, {
      expectedLanguageHint: input.expectedLanguageHint,
      locationContext: input.locationContext,
      context,
    });
  }
}

