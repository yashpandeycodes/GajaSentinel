import crypto from "node:crypto";
import type { AiCommanderSpatialContract } from "@/src/contracts/ai.contract";
import type { GeospatialRepositoryPort } from "@/src/contracts/persistence.contract";
import {
  NoopEvidenceAnalysisNotifier,
  type EvidenceAnalysisNotifier,
} from "../evidence/analysis-notifier";
import { computeHexHammingDistance } from "../evidence/image-hash";
import { AIServiceError } from "../errors";
import {
  InMemoryCorrelationDecisionStore,
  type CorrelationDecisionStorePort,
} from "../ports/ai-store.port";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
} from "../response";
import {
  CorrelationModelOutputSchema,
  CorrelationReviewDecisionSchema,
  SpatialTemporalCorrelationInputSchema,
  type CorrelationDecisionRecord,
  type CorrelationReviewDecisionInput,
  type CorrelationSightingReport,
  type SpatialTemporalCorrelationInput,
} from "../schemas/correlation.schemas";
import {
  IncidentCorrelationInputSchema,
  IncidentCorrelationResultSchema,
  type IncidentCorrelationInput,
  type IncidentCorrelationResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  buildDeterministicSuccess,
  executeValidatedAIOperation,
  haversineDistanceMeters,
  type BaseAIServiceDeps,
} from "./base-ai-service";

const CORRELATION_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL wildlife incident correlation analyst.
Assess whether an incoming sighting report correlates with an existing active human-elephant conflict incident (corroborating sighting or same-herd movement along a corridor) or represents a separate event.
RULES:
- Never invent incident IDs, coordinates, or herd tracks not present in the input.
- Always set requiresHumanVerification: true and advisoryOnly: true.
- Output strictly valid JSON matching the schema.`;

const SPATIAL_TEMPORAL_CORRELATION_INSTRUCTION = `You are the GAJASENTINEL Spatial & Temporal Incident Correlation Analyst assisting Forest Officers.
Backend PostGIS and deterministic filtering have already shortlisted candidate reports and computed exact distances, time deltas, and signal comparisons.
Your role is supporting semantic interpretation and explanation ONLY.

RULES:
1. Classify correlationStatus strictly as one of:
   - "strong_candidate_match": consistent location/time, compatible counts/direction/environment, and no major contradictions.
   - "possible_match": plausible spatial-temporal proximity with partial consistency or minor ambiguity requiring officer review.
   - "insufficient_evidence": poor GPS accuracy, missing counts/direction, or sparse descriptions prevent confident determination.
   - "unrelated_reports": observations describe clearly distinct events, incompatible herds, or conflicting contexts despite proximity.
2. List concrete supportingSignals[], contradictorySignals[], and uncertainties[].
3. Never automatically merge incidents; always set requiresOfficerReview: true.
4. Never invent coordinates, counts, or movement directions not in the deterministic signals.
5. Output strictly valid JSON matching the schema.`;

const EXCLUDED_REPORT_STATUSES = new Set([
  "RESOLVED",
  "CLOSED",
  "REJECTED",
  "DUPLICATE",
  "FALSE_ALARM",
  "resolved",
  "closed",
  "rejected",
  "duplicate",
  "false_alarm",
]);

const IRRELEVANT_CATEGORIES = new Set(["no_incident_reported", "unrelated"]);

export interface IncidentCorrelationServiceDeps extends BaseAIServiceDeps {
  spatialContract?: AiCommanderSpatialContract;
  geospatialRepo?: GeospatialRepositoryPort;
  decisionStore?: CorrelationDecisionStorePort;
  notifier?: EvidenceAnalysisNotifier;
}

/**
 * Service 6: AI-Assisted Spatial & Temporal Incident Correlation Engine
 * Uses PostGIS (`GeospatialRepositoryPort.findIncidentsInRadius`) and deterministic filtering/signals
 * for candidate generation, then invokes Gemini strictly for supporting semantic interpretation.
 */
export class IncidentCorrelationService {
  readonly decisionStore: CorrelationDecisionStorePort;
  private readonly notifier: EvidenceAnalysisNotifier;

  constructor(private readonly deps: IncidentCorrelationServiceDeps) {
    this.decisionStore =
      deps.decisionStore ?? new InMemoryCorrelationDecisionStore();
    this.notifier = deps.notifier ?? new NoopEvidenceAnalysisNotifier();
  }

  /**
   * Existing correlation method retained for backwards compatibility.
   */
  async correlate(
    input: IncidentCorrelationInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<IncidentCorrelationResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.defaultModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "INCIDENT_CORRELATION",
      requestPrefix: "corr",
      input,
      inputSchema: IncidentCorrelationInputSchema,
      modelOverride: targetModel,
      defaultModel: config.defaultModel,
      context,
      requiresHumanApproval: true,
      summarizeOutput: (res) =>
        `type=${res.correlationType}, incident=${res.correlatedIncidentId ?? "none"}, score=${res.correlationScore}`,
      handler: async (validated, requestId) => {
        const startedAt = Date.now();

        if (validated.activeIncidents.length === 0) {
          return buildDeterministicSuccess({
            data: {
              correlatedIncidentId: null,
              correlationScore: 0,
              correlationType: "SEPARATE_EVENT",
              movementVectorSummary:
                "No active incidents provided for spatial-temporal correlation.",
              sharedCorridorOrZone: null,
              linkedReportIds: [validated.report.reportId],
              reasoning:
                "Zero active incidents were within scope; treating sighting as a standalone candidate for officer review.",
              requiresHumanVerification: true,
              advisoryOnly: true,
            },
            model: "deterministic-correlator",
            startedAt,
            requestId,
          });
        }

        const reportTimeMs = new Date(validated.report.observedAt).getTime();
        const enrichedIncidents = await Promise.all(
          validated.activeIncidents.map(async (inc) => {
            const distanceMeters = haversineDistanceMeters(
              {
                latitude: validated.report.latitude,
                longitude: validated.report.longitude,
              },
              { latitude: inc.latitude, longitude: inc.longitude },
            );
            const timeDeltaMinutes = Math.round(
              Math.abs(reportTimeMs - new Date(inc.updatedAt).getTime()) / 60_000,
            );
            const spatialContext = this.deps.spatialContract
              ? await this.deps.spatialContract
                  .getIncidentSpatialContext(inc.incidentId)
                  .catch(() => null)
              : null;

            return {
              ...inc,
              distanceMeters,
              timeDeltaMinutes,
              ...(spatialContext?.cluster
                ? { clusterStatus: spatialContext.cluster.status }
                : {}),
            };
          }),
        );

        const prompt = JSON.stringify(
          {
            sightingReport: validated.report,
            nearbyClusterSummary: validated.nearbyClusterSummary ?? null,
            activeIncidents: enrichedIncidents,
          },
          null,
          2,
        );

        const response = await this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: CORRELATION_SYSTEM_INSTRUCTION,
          contents: prompt,
          schema: IncidentCorrelationResultSchema,
          temperature: 0.15,
        });

        if (response.success && response.data?.correlatedIncidentId) {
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
   * Full Spatial & Temporal Correlation Pipeline:
   * 1. PostGIS + deterministic candidate retrieval & filtering (time window, category, closed/rejected, GPS accuracy).
   * 2. Deterministic correlation signal computation.
   * 3. Gemini supporting semantic reasoning (only when eligible candidates remain).
   * 4. Separate persistence (`autoMerged: false`) + Socket.IO event broadcast via `RealtimeEventBroadcaster`.
   */
  async correlateSpatialTemporal(
    rawInput: SpatialTemporalCorrelationInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<CorrelationDecisionRecord>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("stcorr");
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.defaultModel;

    const parsed = SpatialTemporalCorrelationInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      const errRes = createAIErrorResponse<CorrelationDecisionRecord>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid spatial-temporal correlation input.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: targetModel,
        processingTime: Date.now() - startedAt,
        requestId,
      });
      await this.deps.auditService.recordOperation({
        operation: "INCIDENT_CORRELATION",
        response: errRes,
        context,
        requiresHumanApproval: true,
      });
      return errRes;
    }

    const input = parsed.data;
    const target = input.targetReport;

    // 1. Exclude irrelevant target categories immediately
    if (
      IRRELEVANT_CATEGORIES.has(target.category) ||
      EXCLUDED_REPORT_STATUSES.has(target.status)
    ) {
      const record: CorrelationDecisionRecord = {
        correlationId: `corr-${crypto.randomUUID()}`,
        requestId,
        targetReportId: target.reportId,
        divisionId: target.divisionId,
        candidateIncidentId: null,
        relatedReportIds: [],
        correlationStatus: "unrelated_reports",
        supportingSignals: [],
        contradictorySignals: [],
        uncertainties: [
          `Target report excluded from active correlation (category=${target.category}, status=${target.status}).`,
        ],
        explanation:
          "Report category or status is not eligible for active elephant incident correlation.",
        requiresOfficerReview: true,
        autoMerged: false,
        reviewStatus: "PENDING_REVIEW",
        modelName: "deterministic-postgis-filter",
        createdAt: new Date().toISOString(),
      };
      if (input.persistDecision) {
        await this.decisionStore.saveDecision(record);
      }
      const res = createAISuccessResponse({
        data: record,
        model: record.modelName,
        processingTime: Date.now() - startedAt,
        requestId,
        status: "COMPLETED",
      });
      await this.deps.auditService.recordOperation({
        operation: "INCIDENT_CORRELATION",
        response: res,
        context: { ...context, reportId: target.reportId, divisionId: target.divisionId },
        requiresHumanApproval: false,
      });
      return res;
    }

    // 2. PostGIS candidate retrieval (when GeospatialRepositoryPort is wired) merged with explicit candidates
    const targetMs = Date.parse(target.observedAt);
    const sinceIso = new Date(
      targetMs - input.timeWindowMinutes * 60_000,
    ).toISOString();

    const postgisCandidates: CorrelationSightingReport[] = [];
    if (this.deps.geospatialRepo) {
      const effectivePostgisRadius =
        input.radiusMeters +
        Math.min(
          input.maxGpsUncertaintyBonusMeters,
          target.gpsAccuracyMeters ?? 0,
        );
      const incidents = await this.deps.geospatialRepo
        .findIncidentsInRadius({
          point: { latitude: target.latitude, longitude: target.longitude },
          radiusMeters: effectivePostgisRadius,
          divisionId: target.divisionId,
          statuses: ["reported", "verified", "assigned", "in_progress"],
          sinceIso,
        })
        .catch(() => []);

      for (const inc of incidents) {
        if (inc.id === target.incidentId) continue;
        postgisCandidates.push({
          reportId: `inc-anchor-${inc.id}`,
          incidentId: inc.id,
          divisionId: inc.divisionId,
          description: `Correlated incident ${inc.id} (${inc.severity} / ${inc.status})`,
          category: "elephant_sighting",
          status: inc.status,
          latitude: inc.location.latitude,
          longitude: inc.location.longitude,
          observedAt: inc.reportedAt,
          elephantCount: null,
        });
      }
    }

    const allCandidatesMap = new Map<string, CorrelationSightingReport>();
    for (const c of [...postgisCandidates, ...input.candidateReports]) {
      if (c.reportId !== target.reportId) {
        allCandidatesMap.set(c.reportId, c);
      }
    }

    // 3. Deterministic filtering (status, category, time window, GPS-accuracy-aware radius)
    const deterministicCandidates: Array<{
      candidate: CorrelationSightingReport;
      distanceMeters: number;
      timeDifferenceMinutes: number;
      signals: Record<string, unknown>;
    }> = [];

    const globalUncertainties: string[] = [];
    if (target.gpsAccuracyMeters && target.gpsAccuracyMeters > 150) {
      globalUncertainties.push(
        `Target GPS accuracy is coarse (${target.gpsAccuracyMeters}m > 150m).`,
      );
    }

    for (const cand of allCandidatesMap.values()) {
      if (EXCLUDED_REPORT_STATUSES.has(cand.status)) continue;
      if (IRRELEVANT_CATEGORIES.has(cand.category)) continue;

      const timeDiffMin = Math.round(
        Math.abs(targetMs - Date.parse(cand.observedAt)) / 60_000,
      );
      if (timeDiffMin > input.timeWindowMinutes) continue;

      const distanceMeters = haversineDistanceMeters(
        { latitude: target.latitude, longitude: target.longitude },
        { latitude: cand.latitude, longitude: cand.longitude },
      );

      const accuracyBonus = Math.min(
        input.maxGpsUncertaintyBonusMeters,
        (target.gpsAccuracyMeters ?? 0) + (cand.gpsAccuracyMeters ?? 0),
      );
      const effectiveRadius = input.radiusMeters + accuracyBonus;
      if (distanceMeters > effectiveRadius) continue;

      if (cand.gpsAccuracyMeters && cand.gpsAccuracyMeters > 150) {
        globalUncertainties.push(
          `Candidate ${cand.reportId} GPS accuracy is coarse (${cand.gpsAccuracyMeters}m).`,
        );
      }

      const countDiff =
        typeof target.elephantCount === "number" &&
        typeof cand.elephantCount === "number"
          ? Math.abs(target.elephantCount - cand.elephantCount)
          : null;

      const visualHamming =
        target.imagePerceptualHash && cand.imagePerceptualHash
          ? computeHexHammingDistance(
              target.imagePerceptualHash,
              cand.imagePerceptualHash,
            )
          : null;

      deterministicCandidates.push({
        candidate: cand,
        distanceMeters,
        timeDifferenceMinutes: timeDiffMin,
        signals: {
          geographicDistanceMeters: distanceMeters,
          timeDifferenceMinutes: timeDiffMin,
          targetElephantCount: target.elephantCount ?? null,
          candidateElephantCount: cand.elephantCount ?? null,
          countDifference: countDiff,
          targetDirection: target.movementDirection ?? null,
          candidateDirection: cand.movementDirection ?? null,
          independentCitizenObservation: Boolean(
            target.reporterUserId &&
              cand.reporterUserId &&
              target.reporterUserId !== cand.reporterUserId,
          ),
          visualHashHammingDistance: visualHamming,
        },
      });
    }

    deterministicCandidates.sort((a, b) => a.distanceMeters - b.distanceMeters);

    // 4. Short-circuit cleanly when no candidates survive PostGIS + deterministic filtering
    if (deterministicCandidates.length === 0) {
      const record: CorrelationDecisionRecord = {
        correlationId: `corr-${crypto.randomUUID()}`,
        requestId,
        targetReportId: target.reportId,
        divisionId: target.divisionId,
        candidateIncidentId: null,
        relatedReportIds: [],
        correlationStatus: "unrelated_reports",
        supportingSignals: [],
        contradictorySignals: [],
        uncertainties: globalUncertainties,
        explanation:
          "No active non-closed sighting reports fell within the configured spatial-temporal and GPS uncertainty bounds.",
        requiresOfficerReview: true,
        autoMerged: false,
        reviewStatus: "PENDING_REVIEW",
        modelName: "deterministic-postgis-filter",
        createdAt: new Date().toISOString(),
      };

      if (input.persistDecision) {
        await this.decisionStore.saveDecision(record);
      }

      const res = createAISuccessResponse({
        data: record,
        model: record.modelName,
        processingTime: Date.now() - startedAt,
        requestId,
        status: "COMPLETED",
      });
      await this.deps.auditService.recordOperation({
        operation: "INCIDENT_CORRELATION",
        response: res,
        context: { ...context, reportId: target.reportId, divisionId: target.divisionId },
        requiresHumanApproval: false,
      });
      return res;
    }

    // 5. Gemini supporting semantic interpretation over deterministic candidates & signals
    const prompt = JSON.stringify(
      {
        targetReport: target,
        deterministicUncertainties: globalUncertainties,
        shortlistedCandidates: deterministicCandidates.slice(0, 10),
      },
      null,
      2,
    );

    const aiRes = await this.deps.geminiClient.generateStructured({
      requestId,
      model: targetModel,
      systemInstruction: SPATIAL_TEMPORAL_CORRELATION_INSTRUCTION,
      contents: prompt,
      schema: CorrelationModelOutputSchema,
      temperature: 0.15,
    });

    if (!aiRes.success || !aiRes.data) {
      const failRes = createAIErrorResponse<CorrelationDecisionRecord>({
        error: aiRes.error ?? {
          code: "UPSTREAM_ERROR",
          message: "Correlation semantic reasoning failed.",
          retryable: false,
        },
        model: aiRes.model,
        processingTime: Date.now() - startedAt,
        requestId,
      });
      await this.deps.auditService.recordOperation({
        operation: "INCIDENT_CORRELATION",
        response: failRes,
        context: { ...context, reportId: target.reportId, divisionId: target.divisionId },
        requiresHumanApproval: true,
      });
      return failRes;
    }

    const mergedUncertainties = Array.from(
      new Set([...globalUncertainties, ...aiRes.data.uncertainties]),
    );

    const record: CorrelationDecisionRecord = {
      ...aiRes.data,
      uncertainties: mergedUncertainties,
      requiresOfficerReview: true,
      correlationId: `corr-${crypto.randomUUID()}`,
      requestId,
      targetReportId: target.reportId,
      divisionId: target.divisionId,
      autoMerged: false,
      reviewStatus: "PENDING_REVIEW",
      modelName: aiRes.model,
      createdAt: new Date().toISOString(),
    };

    if (input.persistDecision) {
      await this.decisionStore.saveDecision(record);
    }

    await this.notifier
      .notifyCorrelationUpdated?.({
        correlationId: record.correlationId,
        divisionId: record.divisionId,
        targetReportId: record.targetReportId,
        candidateIncidentId: record.candidateIncidentId,
        relatedReportIds: record.relatedReportIds,
        correlationStatus: record.correlationStatus,
        reviewStatus: record.reviewStatus,
        centroid: { latitude: target.latitude, longitude: target.longitude },
        radiusMeters: input.radiusMeters,
        occurredAt: record.createdAt,
        requiresOfficerReview: true,
      })
      .catch(() => {});

    const response = createAISuccessResponse({
      data: record,
      model: aiRes.model,
      processingTime: Date.now() - startedAt,
      requestId,
      status: "REQUIRES_REVIEW",
    });

    await this.deps.auditService.recordOperation({
      operation: "INCIDENT_CORRELATION",
      response,
      context: {
        ...context,
        reportId: target.reportId,
        incidentId: record.candidateIncidentId ?? undefined,
        divisionId: target.divisionId,
      },
      requiresHumanApproval: true,
      outputSummary: `status=${record.correlationStatus}, related=${record.relatedReportIds.length}`,
    });

    return response;
  }

  /**
   * Officer confirmation or rejection of an AI correlation candidate.
   * Publishes updated Socket.IO correlation event without automatically mutating incidents.
   */
  async reviewCorrelation(
    rawDecision: CorrelationReviewDecisionInput,
    officerId: string,
  ): Promise<AIResponse<CorrelationDecisionRecord>> {
    const startedAt = Date.now();
    const requestId = generateAIRequestId("crev");
    const parsed = CorrelationReviewDecisionSchema.safeParse(rawDecision);

    if (!parsed.success) {
      return createAIErrorResponse<CorrelationDecisionRecord>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid correlation review decision.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: "officer-review",
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const updated = await this.decisionStore.updateReview({
      correlationId: parsed.data.correlationId,
      reviewStatus: parsed.data.decision,
      reviewedByOfficerId: officerId,
      reviewNotes: parsed.data.reviewNotes,
      reviewedAt: new Date().toISOString(),
    });

    if (!updated) {
      return createAIErrorResponse<CorrelationDecisionRecord>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: `Correlation decision "${parsed.data.correlationId}" was not found.`,
          retryable: false,
          statusCode: 404,
        }).toDetail(),
        model: "officer-review",
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    await this.notifier
      .notifyCorrelationUpdated?.({
        correlationId: updated.correlationId,
        divisionId: updated.divisionId,
        targetReportId: updated.targetReportId,
        candidateIncidentId: updated.candidateIncidentId,
        relatedReportIds: updated.relatedReportIds,
        correlationStatus: updated.correlationStatus,
        reviewStatus: updated.reviewStatus,
        occurredAt: updated.reviewedAt ?? new Date().toISOString(),
        requiresOfficerReview: true,
      })
      .catch(() => {});

    return createAISuccessResponse({
      data: updated,
      model: "officer-review",
      processingTime: Date.now() - startedAt,
      requestId,
      status: "COMPLETED",
    });
  }
}
