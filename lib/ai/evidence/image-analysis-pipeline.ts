import crypto from "node:crypto";
import { loadAIConfig } from "../config";
import { classifyGeminiError } from "../errors";
import type { AIAnalysisStorePort } from "../ports/ai-store.port";
import { createAIErrorResponse, createAISuccessResponse, generateAIRequestId } from "../response";
import type { HybridDuplicateScreeningOutput } from "../schemas/duplicate-screening.schemas";
import type { ImageIntelligenceResult } from "../schemas/intelligence.schemas";
import type { DuplicateDetectionService } from "../services/duplicate-detection.service";
import {
  NoopEvidenceAnalysisNotifier,
  type EvidenceAnalysisNotifier,
} from "./analysis-notifier";
import {
  InMemoryEvidenceHashStore,
  screenImageForDuplicates,
  type EvidenceHashStorePort,
  type ImageDuplicateScreeningResult,
} from "./image-hash";
import {
  assertNoClientFilePath,
  InMemoryEvidenceStorageAdapter,
  validateUploadedImage,
  type EvidenceStoragePort,
  type StoredEvidenceObject,
} from "./image-ingestion";
import type { ImageIntelligenceService } from "../services/image-intelligence.service";
import type { AIResponse, AIServiceRequestContext } from "../types";

export type ImageWorkflowStatus =
  | "UPLOADED"
  | "QUEUED"
  | "ANALYSING"
  | "COMPLETED"
  | "FAILED";

export interface SightingImageAnalysisRecord {
  evidenceId: string;
  requestId: string;
  reportId?: string;
  divisionId?: string;
  reporterUserId?: string;
  workflowStatus: ImageWorkflowStatus;
  statusHistory: Array<{ status: ImageWorkflowStatus; at: string }>;
  storedObject: StoredEvidenceObject;
  duplicateScreening: ImageDuplicateScreeningResult;
  hybridDuplicateScreening?: HybridDuplicateScreeningOutput;
  analysis: ImageIntelligenceResult | null;
  modelName: string;
  processedAt?: string;
  errorMessage?: string;
  requiresHumanVerification: true;
  advisoryOnly: true;
}

export interface SightingImageWorkflowStorePort {
  save(record: SightingImageAnalysisRecord): Promise<void>;
  getByEvidenceId(evidenceId: string): Promise<SightingImageAnalysisRecord | null>;
  listByReportId(reportId: string): Promise<SightingImageAnalysisRecord[]>;
}

export class InMemorySightingImageWorkflowStore
  implements SightingImageWorkflowStorePort
{
  private readonly records = new Map<string, SightingImageAnalysisRecord>();

  async save(record: SightingImageAnalysisRecord): Promise<void> {
    this.records.set(record.evidenceId, structuredClone(record));
  }

  async getByEvidenceId(
    evidenceId: string,
  ): Promise<SightingImageAnalysisRecord | null> {
    const found = this.records.get(evidenceId);
    return found ? structuredClone(found) : null;
  }

  async listByReportId(reportId: string): Promise<SightingImageAnalysisRecord[]> {
    return Array.from(this.records.values())
      .filter((r) => r.reportId === reportId)
      .map((r) => structuredClone(r));
  }
}

export interface SightingImageUploadInput {
  bytes: Buffer;
  declaredMimeType?: string | null;
  originalFilename?: string | null;
  clientFilePathAttempt?: string | null;
  reportId?: string;
  incidentId?: string;
  divisionId?: string;
  latitude?: number;
  longitude?: number;
  reporterNotes?: string;
  observedAt?: string;
}

export interface SightingImagePipelineDeps {
  storage?: EvidenceStoragePort;
  hashStore?: EvidenceHashStorePort;
  workflowStore?: SightingImageWorkflowStorePort;
  analysisStore?: AIAnalysisStorePort;
  imageIntelligence: ImageIntelligenceService;
  duplicateDetection?: DuplicateDetectionService;
  notifier?: EvidenceAnalysisNotifier;
}

/**
 * End-to-end multimodal elephant sighting image analysis pipeline:
 * UPLOADED -> QUEUED -> ANALYSING -> COMPLETED / FAILED.
 * Never trusts client-provided file paths and never blocks report submission if Gemini is unavailable.
 */
export class SightingImageAnalysisPipeline {
  readonly storage: EvidenceStoragePort;
  readonly hashStore: EvidenceHashStorePort;
  readonly workflowStore: SightingImageWorkflowStorePort;
  private readonly analysisStore?: AIAnalysisStorePort;
  private readonly imageIntelligence: ImageIntelligenceService;
  private readonly duplicateDetection?: DuplicateDetectionService;
  private readonly notifier: EvidenceAnalysisNotifier;

  constructor(deps: SightingImagePipelineDeps) {
    this.storage = deps.storage ?? new InMemoryEvidenceStorageAdapter();
    this.hashStore = deps.hashStore ?? new InMemoryEvidenceHashStore();
    this.workflowStore =
      deps.workflowStore ?? new InMemorySightingImageWorkflowStore();
    this.analysisStore = deps.analysisStore;
    this.imageIntelligence = deps.imageIntelligence;
    this.duplicateDetection = deps.duplicateDetection;
    this.notifier = deps.notifier ?? new NoopEvidenceAnalysisNotifier();
  }

  private transition(
    record: SightingImageAnalysisRecord,
    nextStatus: ImageWorkflowStatus,
  ): void {
    record.workflowStatus = nextStatus;
    record.statusHistory.push({
      status: nextStatus,
      at: new Date().toISOString(),
    });
  }

  /**
   * Step 1: Validates bytes, rejects client paths, preserves original image in storage,
   * computes SHA-256 + near-duplicate hashes, and moves workflow UPLOADED -> QUEUED.
   */
  async ingestAndQueue(
    input: SightingImageUploadInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<SightingImageAnalysisRecord>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("evid");
    const model = loadAIConfig().multimodalModel;

    try {
      assertNoClientFilePath(input.clientFilePathAttempt);
      const validated = validateUploadedImage({
        bytes: input.bytes,
        declaredMimeType: input.declaredMimeType,
        originalFilename: input.originalFilename,
      });

      const storedObject = await this.storage.putImage(validated);
      const evidenceId = `evid-${crypto.randomUUID()}`;

      const duplicateScreening = await screenImageForDuplicates({
        bytes: validated.bytes,
        evidenceId,
        reportId: input.reportId ?? context?.reportId,
        incidentId: input.incidentId ?? context?.incidentId,
        reporterUserId: context?.actorUserId,
        latitude: input.latitude,
        longitude: input.longitude,
        observedAt: input.observedAt,
        uploadedAt: storedObject.storedAt,
        objectKey: storedObject.objectKey,
        hashStore: this.hashStore,
        persistHash: true,
      });

      let hybridDuplicateScreening: HybridDuplicateScreeningOutput | undefined;
      if (this.duplicateDetection) {
        const hybridRes = await this.duplicateDetection.screenEvidenceHybrid(
          {
            target: {
              evidenceId,
              mediaKind: "image",
              reportId: input.reportId ?? context?.reportId,
              incidentId: input.incidentId ?? context?.incidentId,
              reporterUserId: context?.actorUserId,
              sha256: duplicateScreening.sha256,
              perceptualHash: duplicateScreening.perceptualHash,
              perceptualMethod: duplicateScreening.perceptualMethod,
              latitude: input.latitude,
              longitude: input.longitude,
              observedAt: input.observedAt,
              uploadedAt: storedObject.storedAt,
            },
            persistResult: true,
            enableGeminiComparison: false,
          },
          context,
        );
        if (hybridRes.success && hybridRes.data) {
          hybridDuplicateScreening = hybridRes.data;
        }
      }

      const record: SightingImageAnalysisRecord = {
        evidenceId,
        requestId,
        reportId: input.reportId ?? context?.reportId,
        divisionId: input.divisionId ?? context?.divisionId,
        reporterUserId: context?.actorUserId,
        workflowStatus: "UPLOADED",
        statusHistory: [{ status: "UPLOADED", at: storedObject.storedAt }],
        storedObject,
        duplicateScreening,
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
      return createAIErrorResponse<SightingImageAnalysisRecord>({
        error: classified.toDetail(),
        model,
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }
  }

  /**
   * Step 2: Reads the preserved image securely from storage, runs Gemini multimodal analysis
   * (ANALYSING -> COMPLETED | FAILED), persists AIAnalysis metadata, and publishes notification.
   */
  async runAnalysisForEvidence(
    evidenceId: string,
    options?: {
      reporterNotes?: string;
      observedAt?: string;
      context?: AIServiceRequestContext;
    },
  ): Promise<AIResponse<SightingImageAnalysisRecord>> {
    const startedAt = Date.now();
    const record = await this.workflowStore.getByEvidenceId(evidenceId);
    const fallbackModel = loadAIConfig().multimodalModel;

    if (!record) {
      return createAIErrorResponse<SightingImageAnalysisRecord>({
        error: {
          code: "VALIDATION_ERROR",
          message: `Evidence "${evidenceId}" was not found.`,
          retryable: false,
          statusCode: 404,
        },
        model: fallbackModel,
        processingTime: Date.now() - startedAt,
        requestId: generateAIRequestId("evid-run"),
      });
    }

    this.transition(record, "ANALYSING");
    await this.workflowStore.save(record);

    const storedBytes = await this.storage.getImageBytes(record.storedObject.objectKey);
    if (!storedBytes) {
      this.transition(record, "FAILED");
      record.errorMessage = "Original image could not be retrieved from evidence storage.";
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

    const aiResponse = await this.imageIntelligence.analyzeImage(
      {
        reportId: undefined, // pipeline persists unified record with hashes below
        image: {
          mimeType: record.storedObject.mimeType,
          dataBase64: storedBytes.toString("base64"),
        },
        reporterNotes: options?.reporterNotes,
        observedAt: options?.observedAt,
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
        await this.analysisStore.saveAnalysis({
          reportId: record.reportId,
          modelName: aiResponse.model,
          status: "REQUIRES_REVIEW",
          elephantDetected: aiResponse.data.possibleElephantPresent,
          elephantCount: aiResponse.data.visibleCountEstimate.approximate,
          confidence:
            aiResponse.data.evidenceConfidence.level === "HIGH"
              ? 0.85
              : aiResponse.data.evidenceConfidence.level === "MEDIUM"
                ? 0.6
                : aiResponse.data.evidenceConfidence.level === "LOW"
                  ? 0.3
                  : 0,
          riskLevel: aiResponse.data.suggestedRiskLevel,
          summary: aiResponse.data.summary,
          observations: {
            ...aiResponse.data.observations,
            imageEvidence: {
              evidenceId: record.evidenceId,
              objectKey: record.storedObject.objectKey,
              sha256: record.duplicateScreening.sha256,
              nearDuplicateHash: record.duplicateScreening.nearDuplicateHash,
              exactDuplicateDetected: record.duplicateScreening.exactDuplicateDetected,
              nearDuplicateDetected: record.duplicateScreening.nearDuplicateDetected,
              duplicateCandidates: record.duplicateScreening.candidates,
            },
          },
          rawResponse: aiResponse.data as unknown as Record<string, unknown>,
          requiresHumanVerification: true,
          completedAt: new Date(processedAt),
        });
      }

      await this.notifier
        .notifyImageAnalysisFinished({
          requestId: record.requestId,
          evidenceId: record.evidenceId,
          reportId: record.reportId,
          divisionId: record.divisionId,
          reporterUserId: record.reporterUserId,
          workflowStatus: "COMPLETED",
          model: aiResponse.model,
          processedAt,
          possibleElephantPresent: aiResponse.data.possibleElephantPresent,
          exactDuplicateDetected: record.duplicateScreening.exactDuplicateDetected,
          nearDuplicateDetected: record.duplicateScreening.nearDuplicateDetected,
          duplicateCandidateCount: record.duplicateScreening.candidates.length,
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

    // Failure path: preserve original image & hashes, mark FAILED, notify without blocking report
    this.transition(record, "FAILED");
    record.analysis = null;
    record.errorMessage = aiResponse.error?.message ?? "Gemini image analysis unavailable.";
    await this.workflowStore.save(record);

    if (record.reportId && this.analysisStore) {
      await this.analysisStore
        .saveAnalysis({
          reportId: record.reportId,
          modelName: aiResponse.model,
          status: "FAILED",
          observations: {
            imageEvidence: {
              evidenceId: record.evidenceId,
              objectKey: record.storedObject.objectKey,
              sha256: record.duplicateScreening.sha256,
              nearDuplicateHash: record.duplicateScreening.nearDuplicateHash,
              exactDuplicateDetected: record.duplicateScreening.exactDuplicateDetected,
              nearDuplicateDetected: record.duplicateScreening.nearDuplicateDetected,
            },
          },
          errorMessage: record.errorMessage,
          requiresHumanVerification: true,
          completedAt: new Date(processedAt),
        })
        .catch(() => {});
    }

    await this.notifier
      .notifyImageAnalysisFinished({
        requestId: record.requestId,
        evidenceId: record.evidenceId,
        reportId: record.reportId,
        divisionId: record.divisionId,
        reporterUserId: record.reporterUserId,
        workflowStatus: "FAILED",
        model: aiResponse.model,
        processedAt,
        possibleElephantPresent: null,
        exactDuplicateDetected: record.duplicateScreening.exactDuplicateDetected,
        nearDuplicateDetected: record.duplicateScreening.nearDuplicateDetected,
        duplicateCandidateCount: record.duplicateScreening.candidates.length,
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

  /**
   * Convenience synchronous flow: ingests, screens duplicates, and runs Gemini analysis.
   * Report submission never fails just because Gemini is unavailable — `data` still retains
   * the preserved image, hashes, and `workflowStatus: "FAILED"`.
   */
  async ingestAndAnalyze(
    input: SightingImageUploadInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<SightingImageAnalysisRecord>> {
    const queued = await this.ingestAndQueue(input, context);
    if (!queued.success || !queued.data) {
      return queued;
    }

    return this.runAnalysisForEvidence(queued.data.evidenceId, {
      reporterNotes: input.reporterNotes,
      observedAt: input.observedAt,
      context,
    });
  }
}
