import crypto from "node:crypto";
import { z } from "zod";
import { AIServiceError } from "../errors";
import {
  InMemoryUnifiedExtractionStore,
  type AIAnalysisStorePort,
  type UnifiedExtractionStorePort,
} from "../ports/ai-store.port";
import { createAIErrorResponse, createAISuccessResponse, generateAIRequestId } from "../response";
import {
  UnifiedExtractionInputSchema,
  UnifiedExtractionModelOutputSchema,
  type EvidenceSourceType,
  type UnifiedExtractionInput,
  type UnifiedExtractionModelOutput,
  type UnifiedIncidentIntelligence,
} from "../schemas/unified-extraction.schemas";
import type { AIResponse, AIServiceRequestContext, GeminiConversationMessage } from "../types";
import type { AIAuditService } from "./ai-audit.service";
import type { GeminiClientService } from "./gemini-client.service";

const UNIFIED_EXTRACTION_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL Unified Multimodal Incident Intelligence Extraction Engine.
Combine citizen text, Gemini image analysis, voice transcription/translation, GPS metadata, and existing database context into ONE standardized intelligence object.

CRITICAL EPISTEMIC & ATTRIBUTION RULES:
1. Every extracted field MUST carry accurate source attribution:
   - source: "CITIZEN_INPUT" | "IMAGE_EVIDENCE" | "AUDIO_EVIDENCE" | "GPS_METADATA" | "EXISTING_DATABASE" (or null if value is null).
   - evidenceCategory:
     * "REPORTED" for unverified citizen text or voice claims.
     * "AI_OBSERVED" for Gemini image or audio signal extractions.
     * "VERIFIED_FACT" ONLY for facts explicitly marked verifiedByOfficer: true in existingDatabaseContext.
     * "DEVICE_METADATA" for device GPS coordinates/accuracy/submissionTimestamp.
2. NEVER invent missing details. Use null for unprovided scalar fields and [] for empty lists; list absent critical details in missingInformation.
3. NEVER overwrite, alter, or fabricate device GPS coordinates.
4. Detect and flag contradictions across sources in contradictions[] with flaggedForOfficerReview: true (e.g., citizen count != audio count, image visible count != citizen count, voice location differs from GPS/database village).
5. Preserve clear separation in epistemicDistinction between reportedClaims, aiObservedSignals, and verifiedFacts.
6. Always set requiresHumanVerification: true and advisoryOnly: true.
7. Output strictly valid JSON matching the schema.`;

export interface UnifiedIntelligenceServiceDeps {
  geminiClient: GeminiClientService;
  auditService: AIAuditService;
  extractionStore?: UnifiedExtractionStorePort;
  analysisStore?: AIAnalysisStorePort;
  maxCorrectionAttempts?: number;
}

function appendDeterministicCountContradictions(
  input: UnifiedExtractionInput,
  output: UnifiedExtractionModelOutput,
): UnifiedExtractionModelOutput {
  const observedCounts: Array<{ source: EvidenceSourceType; count: number }> = [];

  if (
    input.citizenReportedCount !== undefined &&
    input.citizenReportedCount !== null
  ) {
    observedCounts.push({
      source: "CITIZEN_INPUT",
      count: input.citizenReportedCount,
    });
  }
  if (
    input.imageAnalysis?.visibleCountEstimate.approximate !== undefined &&
    input.imageAnalysis.visibleCountEstimate.approximate !== null
  ) {
    observedCounts.push({
      source: "IMAGE_EVIDENCE",
      count: input.imageAnalysis.visibleCountEstimate.approximate,
    });
  }
  if (
    input.voiceAnalysis?.reportedCount !== undefined &&
    input.voiceAnalysis.reportedCount !== null
  ) {
    observedCounts.push({
      source: "AUDIO_EVIDENCE",
      count: input.voiceAnalysis.reportedCount,
    });
  }
  if (
    input.existingDatabaseContext?.verifiedElephantCount !== undefined &&
    input.existingDatabaseContext.verifiedElephantCount !== null
  ) {
    observedCounts.push({
      source: "EXISTING_DATABASE",
      count: input.existingDatabaseContext.verifiedElephantCount,
    });
  }

  const distinctCounts = new Set(observedCounts.map((c) => c.count));
  const alreadyHasCountContradiction = output.contradictions.some((c) =>
    c.field.toLowerCase().includes("count"),
  );

  if (distinctCounts.size > 1 && !alreadyHasCountContradiction) {
    const summaryParts = observedCounts
      .map((c) => `${c.source}=${c.count}`)
      .join(", ");
    return {
      ...output,
      contradictions: [
        ...output.contradictions,
        {
          contradictionId: `ctr-count-${crypto.randomUUID().slice(0, 8)}`,
          field: "reportedElephantCount",
          sources: Array.from(new Set(observedCounts.map((c) => c.source))),
          description: `Elephant count mismatch across sources (${summaryParts}).`,
          severity: "MEDIUM",
          flaggedForOfficerReview: true,
        },
      ],
    };
  }

  return output;
}

function parseAndValidateModelOutput(rawText: string | undefined, parsedJson: unknown): {
  ok: true;
  data: UnifiedExtractionModelOutput;
} | {
  ok: false;
  reason: string;
  rawTextForRepair: string;
} {
  let candidate = parsedJson;
  const rawString = rawText ?? (candidate !== undefined ? JSON.stringify(candidate) : "");

  if (candidate === undefined) {
    if (!rawText || rawText.trim().length === 0) {
      return {
        ok: false,
        reason: "Empty model response.",
        rawTextForRepair: "",
      };
    }
    const trimmed = rawText.trim();
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
    try {
      candidate = JSON.parse(fenced ? fenced[1].trim() : trimmed);
    } catch {
      return {
        ok: false,
        reason: "Response was not valid JSON.",
        rawTextForRepair: rawText,
      };
    }
  }

  const validated = UnifiedExtractionModelOutputSchema.safeParse(candidate);
  if (!validated.success) {
    const issues = validated.error.issues
      .map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`)
      .join("; ");
    return {
      ok: false,
      reason: `Schema validation failed: ${issues}`,
      rawTextForRepair: rawString,
    };
  }

  return { ok: true, data: validated.data };
}

/**
 * Unified Multimodal Incident Intelligence Extraction Engine.
 * Combines citizen text, image analysis, voice transcription/translation, GPS metadata,
 * and existing DB context into one source-attributed, contradiction-flagged intelligence record
 * persisted separately from original citizen reports and verified incidents.
 */
export class UnifiedIntelligenceService {
  readonly extractionStore: UnifiedExtractionStorePort;
  private readonly maxCorrectionAttempts: number;

  constructor(private readonly deps: UnifiedIntelligenceServiceDeps) {
    this.extractionStore =
      deps.extractionStore ?? new InMemoryUnifiedExtractionStore();
    this.maxCorrectionAttempts = Math.max(
      0,
      Math.min(3, deps.maxCorrectionAttempts ?? 2),
    );
  }

  async extract(
    rawInput: UnifiedExtractionInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<UnifiedIncidentIntelligence>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("unified");
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.defaultModel;

    const parsedInput = UnifiedExtractionInputSchema.safeParse(rawInput);
    if (!parsedInput.success) {
      const errorRes = createAIErrorResponse<UnifiedIncidentIntelligence>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid unified extraction input.",
          retryable: false,
          statusCode: 400,
          details: parsedInput.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        }).toDetail(),
        model: targetModel,
        processingTime: Date.now() - startedAt,
        requestId,
      });

      await this.deps.auditService.recordOperation({
        operation: "STRUCTURED_EXTRACTION",
        response: errorRes,
        context,
        requiresHumanApproval: true,
      });
      return errorRes;
    }

    const input = parsedInput.data;
    const responseJsonSchema = z.toJSONSchema(
      UnifiedExtractionModelOutputSchema,
    ) as Record<string, unknown>;

    const initialPayload = JSON.stringify(
      {
        reportId: input.reportId ?? null,
        incidentId: input.incidentId ?? null,
        submissionTimestamp: input.submissionTimestamp,
        citizenInput: {
          description: input.citizenDescription ?? null,
          reportedCount: input.citizenReportedCount ?? null,
        },
        imageEvidence: input.imageAnalysis
          ? {
              evidenceId: input.imageEvidenceId ?? null,
              analysis: input.imageAnalysis,
            }
          : null,
        audioEvidence:
          input.voiceAnalysis || input.originalTranscript || input.translatedTranscript
            ? {
                evidenceId: input.voiceEvidenceId ?? null,
                voiceAnalysis: input.voiceAnalysis ?? null,
                originalTranscript: input.originalTranscript ?? null,
                translatedTranscript: input.translatedTranscript ?? null,
              }
            : null,
        gpsMetadata: input.gpsCoordinates
          ? {
              coordinates: input.gpsCoordinates,
              accuracyMeters: input.gpsAccuracyMeters ?? null,
            }
          : null,
        existingDatabaseContext: input.existingDatabaseContext ?? null,
      },
      null,
      2,
    );

    const messages: GeminiConversationMessage[] = [
      {
        role: "user",
        parts: [
          {
            kind: "text",
            text: `Extract unified multimodal incident intelligence from these sources without inventing missing fields or altering device GPS:\n${initialPayload}`,
          },
        ],
      },
    ];

    let correctionAttemptsUsed = 0;
    let lastModel = targetModel;
    let validatedOutput: UnifiedExtractionModelOutput | null = null;
    let lastValidationReason = "Invalid structured output.";

    for (let attempt = 0; attempt <= this.maxCorrectionAttempts; attempt += 1) {
      const genRes = await this.deps.geminiClient.generate({
        requestId,
        model: targetModel,
        systemInstruction: UNIFIED_EXTRACTION_SYSTEM_INSTRUCTION,
        contents: messages,
        responseJsonSchema,
        temperature: 0.1,
      });

      lastModel = genRes.model;

      // Retryable/fatal upstream errors (timeout, quota, invalid key, unavailable) return immediately
      if (!genRes.success || !genRes.data) {
        if (
          genRes.error?.code !== "MALFORMED_RESPONSE" ||
          attempt >= this.maxCorrectionAttempts
        ) {
          const failRes = createAIErrorResponse<UnifiedIncidentIntelligence>({
            error: genRes.error ?? {
              code: "UPSTREAM_ERROR",
              message: "Unified extraction failed.",
              retryable: false,
            },
            model: lastModel,
            processingTime: Date.now() - startedAt,
            requestId,
          });
          await this.deps.auditService.recordOperation({
            operation: "STRUCTURED_EXTRACTION",
            response: failRes,
            context: {
              ...context,
              reportId: input.reportId,
              incidentId: input.incidentId,
            },
            requiresHumanApproval: true,
          });
          return failRes;
        }

        // Malformed JSON from GeminiClientService -> trigger bounded correction attempt
        correctionAttemptsUsed += 1;
        lastValidationReason = genRes.error.message;
        messages.push({
          role: "user",
          parts: [
            {
              kind: "text",
              text: `Your previous response could not be parsed (${lastValidationReason}). Return ONLY valid JSON strictly matching the UnifiedExtractionModelOutput schema.`,
            },
          ],
        });
        continue;
      }

      const check = parseAndValidateModelOutput(
        genRes.data.text,
        genRes.data.parsedJson,
      );

      if (check.ok) {
        validatedOutput = check.data;
        break;
      }

      lastValidationReason = check.reason;
      if (attempt >= this.maxCorrectionAttempts) {
        break;
      }

      correctionAttemptsUsed += 1;
      messages.push({
        role: "model",
        text: check.rawTextForRepair || "{}",
      });
      messages.push({
        role: "user",
        parts: [
          {
            kind: "text",
            text: `Validation failed (${check.reason}). Correct ONLY the invalid fields/types and return valid JSON conforming strictly to the schema.`,
          },
        ],
      });
    }

    if (!validatedOutput) {
      const malformedRes = createAIErrorResponse<UnifiedIncidentIntelligence>({
        error: new AIServiceError({
          code: "MALFORMED_RESPONSE",
          message: `Unified extraction rejected after ${correctionAttemptsUsed} correction attempt(s): ${lastValidationReason}`,
          retryable: false,
        }).toDetail(),
        model: lastModel,
        processingTime: Date.now() - startedAt,
        requestId,
      });

      await this.deps.auditService.recordOperation({
        operation: "STRUCTURED_EXTRACTION",
        response: malformedRes,
        context: {
          ...context,
          reportId: input.reportId,
          incidentId: input.incidentId,
        },
        requiresHumanApproval: true,
      });
      return malformedRes;
    }

    const enrichedOutput = appendDeterministicCountContradictions(
      input,
      validatedOutput,
    );

    const unified: UnifiedIncidentIntelligence = {
      ...enrichedOutput,
      extractionId: `uext-${crypto.randomUUID()}`,
      requestId,
      reportId: input.reportId ?? null,
      incidentId: input.incidentId ?? null,
      submissionTimestamp: input.submissionTimestamp,
      extractedAt: new Date().toISOString(),
      modelName: lastModel,
      correctionAttemptsUsed,
      // Lock device GPS metadata verbatim so AI can never overwrite device coordinates
      deviceGps: {
        coordinates: input.gpsCoordinates
          ? { lat: input.gpsCoordinates.lat, lng: input.gpsCoordinates.lng }
          : null,
        accuracyMeters: input.gpsAccuracyMeters ?? null,
        source: input.gpsCoordinates ? "GPS_METADATA" : null,
        overwrittenByAI: false,
      },
    };

    // Persist separately from original citizen report
    await this.extractionStore.saveExtraction(unified);

    if (input.reportId && this.deps.analysisStore) {
      await this.deps.analysisStore.saveAnalysis({
        reportId: input.reportId,
        modelName: lastModel,
        status: "REQUIRES_REVIEW",
        elephantDetected: unified.reportedElephantCount.value !== 0,
        elephantCount: unified.reportedElephantCount.value,
        summary: `${unified.incidentCategory.value}: ${unified.locationDescription.value ?? "location unspecified"} (contradictions=${unified.contradictions.length})`,
        observations: {
          unifiedExtractionId: unified.extractionId,
          contradictions: unified.contradictions,
          missingInformation: unified.missingInformation,
          epistemicDistinction: unified.epistemicDistinction,
        },
        rawResponse: unified as unknown as Record<string, unknown>,
        requiresHumanVerification: true,
        completedAt: new Date(unified.extractedAt),
      });
    }

    const successRes = createAISuccessResponse({
      data: unified,
      model: lastModel,
      processingTime: Date.now() - startedAt,
      requestId,
      status: "REQUIRES_REVIEW",
    });

    await this.deps.auditService.recordOperation({
      operation: "STRUCTURED_EXTRACTION",
      response: successRes,
      context: {
        ...context,
        reportId: input.reportId,
        incidentId: input.incidentId,
      },
      requiresHumanApproval: true,
      outputSummary: `extractionId=${unified.extractionId}, category=${unified.incidentCategory.value}, contradictions=${unified.contradictions.length}`,
    });

    return successRes;
  }

  async getByExtractionId(
    extractionId: string,
  ): Promise<UnifiedIncidentIntelligence | null> {
    return this.extractionStore.getByExtractionId(extractionId);
  }

  async listByReportId(
    reportId: string,
  ): Promise<UnifiedIncidentIntelligence[]> {
    return this.extractionStore.listByReportId(reportId);
  }

  async listByIncidentId(
    incidentId: string,
  ): Promise<UnifiedIncidentIntelligence[]> {
    return this.extractionStore.listByIncidentId(incidentId);
  }
}

