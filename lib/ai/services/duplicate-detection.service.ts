import crypto from "node:crypto";
import { AIServiceError } from "../errors";
import {
  computeAudioFingerprints,
  computeHexHammingDistance,
  computeImageFingerprints,
  DUPLICATE_THRESHOLDS,
  type EvidenceHashStorePort,
} from "../evidence/image-hash";
import {
  InMemoryDuplicateScreeningStore,
  type DuplicateScreeningStorePort,
} from "../ports/ai-store.port";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
} from "../response";
import {
  DuplicateReviewDecisionSchema,
  GeminiSemanticComparisonSchema,
  HybridDuplicateScreeningInputSchema,
  type DuplicateReviewDecisionInput,
  type DuplicateType,
  type HybridDuplicateMatchDetail,
  type HybridDuplicateScreeningInput,
  type HybridDuplicateScreeningOutput,
  type HybridEvidenceCandidateInput,
} from "../schemas/duplicate-screening.schemas";
import {
  DuplicateDetectionInputSchema,
  DuplicateDetectionResultSchema,
  type DuplicateDetectionInput,
  type DuplicateDetectionResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  buildDeterministicSuccess,
  executeValidatedAIOperation,
  haversineDistanceMeters,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const DUPLICATE_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL sighting deduplication analyst.
Compare the target sighting report against nearby spatial-temporal candidate reports and determine whether they likely describe the same elephant sighting event.
RULES:
- Use the provided exact distanceMeters and timeDeltaMinutes values without altering them.
- Never automatically mark a report as duplicate in any database; only provide a recommendation with requiresHumanVerification: true and advisoryOnly: true.
- Output strictly valid JSON matching the schema.`;

const GEMINI_SEMANTIC_COMPARISON_INSTRUCTION = `You are the GAJASENTINEL visual context comparator.
Compare two sighting evidence descriptions/contexts when algorithmic hash similarity is inconclusive.
RULES:
- Different photographs of the same elephant (different angles, lighting, framing, or independent citizens) are NOT duplicate evidence.
- Provide supporting visual context comparison ONLY. Never instruct automatic rejection.
- Always set supportingOnly: true and output valid JSON matching the schema.`;

export interface DuplicateDetectionServiceDeps extends BaseAIServiceDeps {
  hashStore?: EvidenceHashStorePort;
  screeningStore?: DuplicateScreeningStorePort;
}

function secondsBetween(isoA?: string, isoB?: string): number | null {
  if (!isoA || !isoB) return null;
  const a = Date.parse(isoA);
  const b = Date.parse(isoB);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round(Math.abs(a - b) / 1000);
}

/**
 * Service 5: Hybrid Duplicate Evidence Detection Service
 * Combines exact SHA-256 hashing, perceptual dHash / SimHash Hamming distance,
 * audio file hashing, GPS/timestamp/incident metadata screening, and optional
 * Gemini supporting comparison with mandatory officer review.
 */
export class DuplicateDetectionService {
  readonly screeningStore: DuplicateScreeningStorePort;
  private readonly hashStore?: EvidenceHashStorePort;

  constructor(private readonly deps: DuplicateDetectionServiceDeps) {
    this.hashStore = deps.hashStore;
    this.screeningStore =
      deps.screeningStore ?? new InMemoryDuplicateScreeningStore();
  }

  /**
   * Existing text-report duplicate detection method (retained for backwards compatibility).
   */
  async detectDuplicates(
    input: DuplicateDetectionInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<DuplicateDetectionResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.fastModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "DUPLICATE_DETECTION",
      requestPrefix: "dedupe",
      input,
      inputSchema: DuplicateDetectionInputSchema,
      modelOverride: targetModel,
      defaultModel: config.fastModel,
      context,
      requiresHumanApproval: true,
      summarizeOutput: (res) =>
        `likelyDuplicate=${res.isLikelyDuplicate}, confidence=${res.duplicateConfidence}, matched=${res.matchedReportId ?? "none"}`,
      handler: async (validated, requestId) => {
        const startedAt = Date.now();
        const targetTimeMs = new Date(validated.targetReport.observedAt).getTime();

        const shortlisted = validated.candidateReports
          .filter((c) => c.reportId !== validated.targetReport.reportId)
          .map((candidate) => {
            const distanceMeters = haversineDistanceMeters(
              {
                latitude: validated.targetReport.latitude,
                longitude: validated.targetReport.longitude,
              },
              {
                latitude: candidate.latitude,
                longitude: candidate.longitude,
              },
            );
            const timeDeltaMinutes = Math.round(
              Math.abs(targetTimeMs - new Date(candidate.observedAt).getTime()) /
                60_000,
            );
            return { candidate, distanceMeters, timeDeltaMinutes };
          })
          .filter(
            (item) =>
              item.distanceMeters <= validated.maxRadiusMeters &&
              item.timeDeltaMinutes <= validated.timeWindowMinutes,
          )
          .sort((a, b) => a.distanceMeters - b.distanceMeters)
          .slice(0, 10);

        if (shortlisted.length === 0) {
          return buildDeterministicSuccess({
            data: {
              isLikelyDuplicate: false,
              duplicateConfidence: 0,
              matchedReportId: null,
              candidates: [],
              recommendation: "KEEP_SEPARATE",
              summary:
                "No candidate reports fell within the configured spatial-temporal duplicate window.",
              requiresHumanVerification: true,
              advisoryOnly: true,
            },
            model: "deterministic-prefilter",
            startedAt,
            requestId,
            status: "COMPLETED",
          });
        }

        const prompt = JSON.stringify(
          {
            targetReport: validated.targetReport,
            shortlistedCandidates: shortlisted.map((s) => ({
              ...s.candidate,
              distanceMeters: s.distanceMeters,
              timeDeltaMinutes: s.timeDeltaMinutes,
            })),
          },
          null,
          2,
        );

        const response = await this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: DUPLICATE_SYSTEM_INSTRUCTION,
          contents: prompt,
          schema: DuplicateDetectionResultSchema,
          temperature: 0.1,
        });

        if (response.success && response.data?.isLikelyDuplicate) {
          return {
            ...response,
            status: "REQUIRES_REVIEW",
          };
        }

        return response;
      },
    });
  }

  /**
   * Hybrid Evidence Duplicate Screening combining exact SHA-256, perceptual Hamming distance,
   * audio hashes, GPS/timestamp/incident metadata, and optional Gemini supporting comparison.
   */
  async screenEvidenceHybrid(
    rawInput: HybridDuplicateScreeningInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<HybridDuplicateScreeningOutput>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("hdup");
    const config = this.deps.geminiClient.getConfig();

    const parsed = HybridDuplicateScreeningInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      const errRes = createAIErrorResponse<HybridDuplicateScreeningOutput>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid hybrid duplicate screening input.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: "hybrid-duplicate-engine",
        processingTime: Date.now() - startedAt,
        requestId,
      });
      await this.deps.auditService.recordOperation({
        operation: "DUPLICATE_DETECTION",
        response: errRes,
        context,
        requiresHumanApproval: true,
      });
      return errRes;
    }

    const input = parsed.data;
    const target = { ...input.target };

    // Compute hashes from raw bytes if provided and hashes weren't precomputed
    if (target.bytesBase64) {
      const bytes = Buffer.from(target.bytesBase64, "base64");
      if (target.mediaKind === "image") {
        const fp = computeImageFingerprints(bytes);
        target.sha256 = target.sha256 ?? fp.sha256;
        target.perceptualHash = target.perceptualHash ?? fp.perceptualHash;
        target.perceptualMethod = target.perceptualMethod ?? fp.perceptualMethod;
      } else if (target.mediaKind === "audio") {
        const afp = computeAudioFingerprints(bytes);
        target.sha256 = target.sha256 ?? afp.sha256;
        target.audioFingerprint = target.audioFingerprint ?? afp.audioFingerprint;
      }
    }

    let candidateList: HybridEvidenceCandidateInput[] = input.candidates ?? [];
    if (candidateList.length === 0 && this.hashStore) {
      const stored = await this.hashStore.listAll(
        target.mediaKind === "audio" ? "audio" : "image",
      );
      candidateList = stored.map((s) => ({
        evidenceId: s.evidenceId,
        mediaKind: s.mediaKind ?? "image",
        reportId: s.reportId,
        incidentId: s.incidentId,
        reporterUserId: s.reporterUserId,
        sha256: s.sha256,
        perceptualHash: s.perceptualHash ?? s.nearDuplicateHash,
        perceptualMethod: s.perceptualMethod,
        audioFingerprint: s.nearDuplicateHash,
        latitude: s.latitude,
        longitude: s.longitude,
        observedAt: s.observedAt ?? s.createdAt,
        uploadedAt: s.uploadedAt ?? s.createdAt,
        visualContextSummary: s.visualContextSummary,
      }));
    }

    const matches: HybridDuplicateMatchDetail[] = [];
    const inconclusiveCandidates: Array<{
      candidate: HybridEvidenceCandidateInput;
      hamming: number;
      similarity: number;
      geoDist: number | null;
      timeDiff: number | null;
    }> = [];

    for (const cand of candidateList) {
      if (cand.evidenceId === target.evidenceId) continue;

      const geoDist =
        target.latitude !== undefined &&
        target.longitude !== undefined &&
        cand.latitude !== undefined &&
        cand.longitude !== undefined
          ? haversineDistanceMeters(
              { latitude: target.latitude, longitude: target.longitude },
              { latitude: cand.latitude, longitude: cand.longitude },
            )
          : null;

      const timeDiff = secondsBetween(target.observedAt, cand.observedAt);
      const uploadTimeDiff = secondsBetween(target.uploadedAt, cand.uploadedAt);
      const sameIncidentId = Boolean(
        target.incidentId && cand.incidentId && target.incidentId === cand.incidentId,
      );
      const sameReporter = Boolean(
        target.reporterUserId &&
          cand.reporterUserId &&
          target.reporterUserId === cand.reporterUserId,
      );

      // 1. Audio duplicate screening (hash + audio fingerprint ONLY — never transcript text similarity)
      if (target.mediaKind === "audio" && cand.mediaKind === "audio") {
        if (target.sha256 && cand.sha256 && target.sha256 === cand.sha256) {
          matches.push({
            evidenceId: cand.evidenceId,
            reportId: cand.reportId,
            incidentId: cand.incidentId,
            matchType: "EXACT_AUDIO",
            hammingDistance: 0,
            similarityScore: DUPLICATE_THRESHOLDS.EXACT_SIMILARITY,
            geographicDistanceMeters: geoDist,
            timeDifferenceSeconds: timeDiff,
            uploadTimeDifferenceSeconds: uploadTimeDiff,
            sameIncidentId,
            sameReporter,
            reasons: ["Exact SHA-256 audio file match."],
          });
          continue;
        }
        if (target.audioFingerprint && cand.audioFingerprint) {
          const dist = computeHexHammingDistance(
            target.audioFingerprint,
            cand.audioFingerprint,
          );
          if (dist <= DUPLICATE_THRESHOLDS.AUDIO_NEAR_DUPLICATE_MAX_HAMMING) {
            matches.push({
              evidenceId: cand.evidenceId,
              reportId: cand.reportId,
              incidentId: cand.incidentId,
              matchType: "NEAR_DUPLICATE_AUDIO",
              hammingDistance: dist,
              similarityScore: Number(((64 - dist) / 64).toFixed(3)),
              geographicDistanceMeters: geoDist,
              timeDifferenceSeconds: timeDiff,
              uploadTimeDifferenceSeconds: uploadTimeDiff,
              sameIncidentId,
              sameReporter,
              reasons: [
                `Audio structural fingerprint Hamming distance ${dist} <= ${DUPLICATE_THRESHOLDS.AUDIO_NEAR_DUPLICATE_MAX_HAMMING}.`,
              ],
            });
            continue;
          }
        }
      }

      // 2. Image exact & perceptual duplicate screening
      if (target.mediaKind === "image" && cand.mediaKind === "image") {
        if (target.sha256 && cand.sha256 && target.sha256 === cand.sha256) {
          const isReusedOld =
            timeDiff !== null &&
            timeDiff >= DUPLICATE_THRESHOLDS.REUSED_PHOTO_MIN_AGE_SECONDS;
          matches.push({
            evidenceId: cand.evidenceId,
            reportId: cand.reportId,
            incidentId: cand.incidentId,
            matchType: isReusedOld ? "REUSED_OLD_PHOTOGRAPH" : "EXACT_IMAGE",
            hammingDistance: 0,
            similarityScore: DUPLICATE_THRESHOLDS.EXACT_SIMILARITY,
            geographicDistanceMeters: geoDist,
            timeDifferenceSeconds: timeDiff,
            uploadTimeDifferenceSeconds: uploadTimeDiff,
            sameIncidentId,
            sameReporter,
            reasons: [
              isReusedOld
                ? `Exact SHA-256 image match with ${Math.round(timeDiff! / 3600)}h time gap (possible reused old photograph).`
                : "Exact SHA-256 image file match.",
            ],
          });
          continue;
        }

        if (target.perceptualHash && cand.perceptualHash) {
          const dist = computeHexHammingDistance(
            target.perceptualHash,
            cand.perceptualHash,
          );
          const similarity = Number(((64 - dist) / 64).toFixed(3));
          const maxNear =
            target.perceptualMethod === "dhash64-png" &&
            cand.perceptualMethod === "dhash64-png"
              ? DUPLICATE_THRESHOLDS.IMAGE_NEAR_DUPLICATE_MAX_HAMMING
              : DUPLICATE_THRESHOLDS.SIMHASH_MAX_HAMMING;

          if (dist <= maxNear) {
            const isReusedOld =
              timeDiff !== null &&
              timeDiff >= DUPLICATE_THRESHOLDS.REUSED_PHOTO_MIN_AGE_SECONDS;
            matches.push({
              evidenceId: cand.evidenceId,
              reportId: cand.reportId,
              incidentId: cand.incidentId,
              matchType: isReusedOld
                ? "REUSED_OLD_PHOTOGRAPH"
                : "NEAR_DUPLICATE_IMAGE",
              hammingDistance: dist,
              similarityScore: similarity,
              geographicDistanceMeters: geoDist,
              timeDifferenceSeconds: timeDiff,
              uploadTimeDifferenceSeconds: uploadTimeDiff,
              sameIncidentId,
              sameReporter,
              reasons: [
                isReusedOld
                  ? `Perceptual hash match (Hamming=${dist}) with ${Math.round(timeDiff! / 3600)}h gap (possible reused old photograph).`
                  : `Perceptual hash near-duplicate (Hamming=${dist} <= ${maxNear}, similarity=${similarity}).`,
              ],
            });
            continue;
          }

          if (dist <= DUPLICATE_THRESHOLDS.IMAGE_INCONCLUSIVE_MAX_HAMMING) {
            inconclusiveCandidates.push({
              candidate: cand,
              hamming: dist,
              similarity,
              geoDist,
              timeDiff,
            });
          }
        }
      }

      // 3. Metadata proximity screening (never treats distinct photos of same elephant as duplicate media)
      const closeInSpaceAndTime =
        geoDist !== null &&
        timeDiff !== null &&
        geoDist <= DUPLICATE_THRESHOLDS.METADATA_MAX_DISTANCE_METERS &&
        timeDiff <= DUPLICATE_THRESHOLDS.METADATA_MAX_TIME_DIFF_SECONDS;

      if (closeInSpaceAndTime || sameIncidentId) {
        const distinctImageHashes =
          target.mediaKind === "image" &&
          cand.mediaKind === "image" &&
          target.sha256 &&
          cand.sha256 &&
          target.sha256 !== cand.sha256;

        matches.push({
          evidenceId: cand.evidenceId,
          reportId: cand.reportId,
          incidentId: cand.incidentId,
          matchType: "METADATA_PROXIMITY_SUBMISSION",
          hammingDistance:
            target.perceptualHash && cand.perceptualHash
              ? computeHexHammingDistance(target.perceptualHash, cand.perceptualHash)
              : null,
          similarityScore: null,
          geographicDistanceMeters: geoDist,
          timeDifferenceSeconds: timeDiff,
          uploadTimeDifferenceSeconds: uploadTimeDiff,
          sameIncidentId,
          sameReporter,
          reasons: [
            distinctImageHashes && !sameReporter
              ? `Different citizen submitted distinct photograph within ${geoDist ?? "?"}m and ${timeDiff ?? "?"}s — likely independent corroboration of same incident.`
              : `Submitted within spatial-temporal proximity (${geoDist ?? "?"}m, ${timeDiff ?? "?"}s).`,
          ],
        });
      }
    }

    // 4. Optional Gemini-assisted semantic comparison ONLY when algorithmic hash similarity is inconclusive
    let geminiComparison: HybridDuplicateScreeningOutput["geminiSupportingComparison"];
    if (
      input.enableGeminiComparison &&
      matches.every((m) => m.matchType === "METADATA_PROXIMITY_SUBMISSION") &&
      inconclusiveCandidates.length > 0 &&
      target.visualContextSummary &&
      inconclusiveCandidates[0]?.candidate.visualContextSummary
    ) {
      const topInconclusive = inconclusiveCandidates[0]!;
      const semRes = await this.deps.geminiClient.generateStructured({
        requestId,
        model: config.fastModel,
        systemInstruction: GEMINI_SEMANTIC_COMPARISON_INSTRUCTION,
        contents: JSON.stringify(
          {
            targetVisualContext: target.visualContextSummary,
            candidateVisualContext: topInconclusive.candidate.visualContextSummary,
            perceptualHammingDistance: topInconclusive.hamming,
            note: "Different photographs of the same elephant must NOT be assumed to be duplicates.",
          },
          null,
          2,
        ),
        schema: GeminiSemanticComparisonSchema,
        temperature: 0.1,
      });

      if (semRes.success && semRes.data) {
        geminiComparison = {
          invoked: true,
          ...semRes.data,
          supportingOnly: true,
        };
        if (semRes.data.samePhotographLikely) {
          matches.push({
            evidenceId: topInconclusive.candidate.evidenceId,
            reportId: topInconclusive.candidate.reportId,
            incidentId: topInconclusive.candidate.incidentId,
            matchType: "INCONCLUSIVE_SIMILARITY",
            hammingDistance: topInconclusive.hamming,
            similarityScore: topInconclusive.similarity,
            geographicDistanceMeters: topInconclusive.geoDist,
            timeDifferenceSeconds: topInconclusive.timeDiff,
            uploadTimeDifferenceSeconds: secondsBetween(
              target.uploadedAt,
              topInconclusive.candidate.uploadedAt,
            ),
            sameIncidentId: Boolean(
              target.incidentId &&
                topInconclusive.candidate.incidentId === target.incidentId,
            ),
            sameReporter: Boolean(
              target.reporterUserId &&
                topInconclusive.candidate.reporterUserId === target.reporterUserId,
            ),
            reasons: [
              `Inconclusive perceptual hash (Hamming=${topInconclusive.hamming}); Gemini supporting context notes: ${semRes.data.reasoning}`,
            ],
          });
        }
      }
    }

    // Prioritize strongest duplicate signal
    const priorityRank: Record<DuplicateType, number> = {
      EXACT_IMAGE: 7,
      REUSED_OLD_PHOTOGRAPH: 6,
      EXACT_AUDIO: 6,
      NEAR_DUPLICATE_IMAGE: 5,
      NEAR_DUPLICATE_AUDIO: 5,
      INCONCLUSIVE_SIMILARITY: 3,
      METADATA_PROXIMITY_SUBMISSION: 2,
      NONE: 0,
    };

    const sortedMatches = [...matches].sort(
      (a, b) => priorityRank[b.matchType] - priorityRank[a.matchType],
    );
    const primary = sortedMatches[0];

    const isMediaDuplicate = Boolean(
      primary &&
        primary.matchType !== "METADATA_PROXIMITY_SUBMISSION" &&
        primary.matchType !== "NONE",
    );

    // Independent citizens submitting distinct photos of the same incident are flagged for officer correlation,
    // NOT auto-treated as duplicate evidence.
    const isSameReporterMetadataOverlap = Boolean(
      primary?.matchType === "METADATA_PROXIMITY_SUBMISSION" && primary.sameReporter,
    );

    const isPotentialDuplicate = isMediaDuplicate || isSameReporterMetadataOverlap;
    const duplicateType: DuplicateType = primary?.matchType ?? "NONE";

    let explanation = "No duplicate or overlapping evidence detected.";
    if (primary) {
      if (
        primary.matchType === "METADATA_PROXIMITY_SUBMISSION" &&
        !primary.sameReporter
      ) {
        explanation = `Independent observation proximity detected (${primary.geographicDistanceMeters ?? "?"}m, ${primary.timeDifferenceSeconds ?? "?"}s) with distinct media; do not auto-merge or reject—review as possible corroboration.`;
      } else {
        explanation = primary.reasons.join(" ");
      }
    }

    const output: HybridDuplicateScreeningOutput = {
      screeningId: `dscr-${crypto.randomUUID()}`,
      targetEvidenceId: target.evidenceId,
      reportId: target.reportId,
      incidentId: target.incidentId,
      isPotentialDuplicate,
      duplicateType,
      matchingEvidenceIds: sortedMatches.map((m) => m.evidenceId),
      similarityScore: primary?.similarityScore ?? null,
      geographicDistance: primary?.geographicDistanceMeters ?? null,
      timeDifference: primary?.timeDifferenceSeconds ?? null,
      explanation,
      requiresOfficerReview: sortedMatches.length > 0,
      autoRejected: false,
      ...(geminiComparison ? { geminiSupportingComparison: geminiComparison } : {}),
      matches: sortedMatches,
      reviewStatus: "PENDING_REVIEW",
      screenedAt: new Date().toISOString(),
    };

    if (input.persistResult) {
      await this.screeningStore.saveScreening(output);
    }

    const response = createAISuccessResponse({
      data: output,
      model: geminiComparison?.invoked ? config.fastModel : "hybrid-duplicate-engine",
      processingTime: Date.now() - startedAt,
      requestId,
      status: sortedMatches.length > 0 ? "REQUIRES_REVIEW" : "COMPLETED",
    });

    await this.deps.auditService.recordOperation({
      operation: "DUPLICATE_DETECTION",
      response,
      context: {
        ...context,
        reportId: target.reportId,
        incidentId: target.incidentId,
      },
      requiresHumanApproval: true,
      outputSummary: `type=${duplicateType}, potential=${isPotentialDuplicate}, matches=${sortedMatches.length}`,
    });

    return response;
  }

  /**
   * Officer review mechanism for duplicate screening results.
   */
  async reviewScreening(
    rawDecision: DuplicateReviewDecisionInput,
    officerId: string,
  ): Promise<AIResponse<HybridDuplicateScreeningOutput>> {
    const startedAt = Date.now();
    const requestId = generateAIRequestId("drev");
    const parsed = DuplicateReviewDecisionSchema.safeParse(rawDecision);

    if (!parsed.success) {
      return createAIErrorResponse<HybridDuplicateScreeningOutput>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid duplicate review decision.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: "officer-review",
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const updated = await this.screeningStore.updateReview({
      screeningId: parsed.data.screeningId,
      reviewStatus: parsed.data.decision,
      reviewedByOfficerId: officerId,
      reviewNotes: parsed.data.reviewNotes,
      reviewedAt: new Date().toISOString(),
    });

    if (!updated) {
      return createAIErrorResponse<HybridDuplicateScreeningOutput>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: `Duplicate screening "${parsed.data.screeningId}" was not found.`,
          retryable: false,
          statusCode: 404,
        }).toDetail(),
        model: "officer-review",
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    return createAISuccessResponse({
      data: updated,
      model: "officer-review",
      processingTime: Date.now() - startedAt,
      requestId,
      status: "COMPLETED",
    });
  }
}
