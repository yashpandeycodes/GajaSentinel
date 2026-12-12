import crypto from "node:crypto";
import type { AiCommanderSpatialContract } from "@/src/contracts/ai.contract";
import {
  InMemoryIncidentSummaryStore,
  type IncidentSummaryStorePort,
} from "../ports/ai-store.port";
import { createAISuccessResponse } from "../response";
import {
  IncidentSummarizationInputSchema,
  IncidentSummaryModelOutputSchema,
  type IncidentSummarizationInput,
  type IncidentSummaryResult,
} from "../schemas/intelligence.schemas";
import type { AIResponse, AIServiceRequestContext } from "../types";
import {
  executeValidatedAIOperation,
  haversineDistanceMeters,
  type BaseAIServiceDeps,
} from "./base-ai-service";

export const INCIDENT_SUMMARY_PROMPT_VERSION = "incident-summary-v2.0.0";

const SUMMARIZATION_SYSTEM_INSTRUCTION = `You are the GAJASENTINEL Incident Summarisation Engine assisting Forest Officers.
Generate concise and detailed incident summaries in BOTH English and Odia from the provided operational context.

NON-NEGOTIABLE GUARDRAILS:
1. NEVER fabricate facts, coordinates, herd movement directions, or field dispatches not present in the input.
2. NEVER describe an unverified sighting or unverified report as a confirmed fact.
   - If verified === false, confirmedFacts MUST be [] (or contain ONLY explicitly verified backend metadata), and ALL citizen/AI observations belong in reportedClaims.
3. NEVER blindly sum elephant counts across correlated reports (e.g., two reports of "3 elephants" is NOT "6 elephants"). Report a range [min..max] and explain correlation uncertainty in elephantCountSummary.
4. Use ONLY the provided backend nearbySettlements geospatial results for nearbySettlementsSummary. If empty, state that no backend geospatial settlement data was provided.
5. Include ISO timestamps on chronologicalTimeline entries for important observations, verifications, and assignments.
6. Explicitly surface contradictions (contradictions[]), missing information (missingInformation[]), and uncertainties (uncertainties[]).
7. Always set advisoryOnly: true and output strictly valid JSON matching the schema.`;

export interface IncidentSummarizationServiceDeps extends BaseAIServiceDeps {
  summaryStore?: IncidentSummaryStorePort;
  spatialContract?: AiCommanderSpatialContract;
}

function computeCountStats(input: IncidentSummarizationInput): {
  minReported: number | null;
  maxReported: number | null;
  verifiedCount: number | null;
} {
  const counts: number[] = [];
  for (const r of input.reports) {
    if (typeof r.elephantCount === "number") counts.push(r.elephantCount);
  }
  for (const img of input.imageAnalyses) {
    if (typeof img.approximateCount === "number") counts.push(img.approximateCount);
  }
  for (const v of input.voiceTranscripts) {
    if (typeof v.reportedCount === "number") counts.push(v.reportedCount);
  }

  return {
    minReported: counts.length > 0 ? Math.min(...counts) : null,
    maxReported: counts.length > 0 ? Math.max(...counts) : null,
    verifiedCount:
      input.verified && typeof input.elephantCountVerified === "number"
        ? input.elephantCountVerified
        : null,
  };
}

/**
 * Service 7: AI Incident Summarisation Engine
 * Produces bilingual (English & Odia), source-attributed, versioned incident summaries
 * strictly distinguishing confirmed facts from unverified reported claims.
 */
export class IncidentSummarizationService {
  readonly summaryStore: IncidentSummaryStorePort;
  private readonly spatialContract?: AiCommanderSpatialContract;

  constructor(private readonly deps: IncidentSummarizationServiceDeps) {
    this.summaryStore =
      deps.summaryStore ?? new InMemoryIncidentSummaryStore();
    this.spatialContract = deps.spatialContract;
  }

  async summarize(
    input: IncidentSummarizationInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<IncidentSummaryResult>> {
    const config = this.deps.geminiClient.getConfig();
    const targetModel = context?.modelOverride ?? config.defaultModel;

    return executeValidatedAIOperation({
      deps: this.deps,
      operation: "INCIDENT_SUMMARIZATION",
      requestPrefix: "sum",
      input,
      inputSchema: IncidentSummarizationInputSchema,
      modelOverride: targetModel,
      defaultModel: config.defaultModel,
      context: {
        ...context,
        incidentId:
          typeof input === "object" && input !== null && "incidentId" in input
            ? String((input as { incidentId?: unknown }).incidentId ?? "")
            : context?.incidentId,
      },
      requiresHumanApproval: false,
      summarizeOutput: (res) =>
        `v${res.version} (${res.promptVersion}): ${res.shortSummary}`,
      handler: async (validated, requestId) => {
        const startedAt = Date.now();
        let hydrated = validated;

        // Hydrate nearby settlements from backend geospatial contract when not already passed
        if (hydrated.nearbySettlements.length === 0 && this.spatialContract) {
          const spatial = await this.spatialContract
            .getIncidentSpatialContext(hydrated.incidentId)
            .catch(() => null);
          if (spatial) {
            hydrated = {
              ...hydrated,
              nearbySettlements: spatial.nearbyVillages.map((v) => ({
                villageId: v.id,
                name: v.name,
                distanceMeters: haversineDistanceMeters(
                  {
                    latitude: hydrated.location.lat,
                    longitude: hydrated.location.lng,
                  },
                  v.location,
                ),
                population: v.population,
              })),
            };
          }
        }

        const countStats = computeCountStats(hydrated);
        const prompt = JSON.stringify(
          {
            ...hydrated,
            deterministicHints: {
              relatedReportCount: hydrated.reports.length,
              reportedCountRange: countStats,
              promptVersion: INCIDENT_SUMMARY_PROMPT_VERSION,
            },
          },
          null,
          2,
        );

        const rawRes = await this.deps.geminiClient.generateStructured({
          requestId,
          model: targetModel,
          systemInstruction: SUMMARIZATION_SYSTEM_INSTRUCTION,
          contents: prompt,
          schema: IncidentSummaryModelOutputSchema,
          temperature: 0.15,
        });

        if (!rawRes.success || !rawRes.data) {
          return {
            ...rawRes,
            data: null,
          };
        }

        const modelOut = rawRes.data;

        // Hard safety guardrails:
        // 1. Lock incidentId & exact backend relatedReportCount
        // 2. If incident is unverified, do not leave unverified sighting claims in confirmedFacts
        // 3. Enforce deterministic min/max/verified count bounds instead of summed totals
        const confirmedFacts = hydrated.verified ? modelOut.confirmedFacts : [];
        const downgradedClaims =
          !hydrated.verified && modelOut.confirmedFacts.length > 0
            ? [...modelOut.reportedClaims, ...modelOut.confirmedFacts]
            : modelOut.reportedClaims;

        const existingHistory = await this.summaryStore.listByIncidentId(
          hydrated.incidentId,
        );
        const version = existingHistory.length + 1;
        const generatedAt = new Date().toISOString();

        const fullSummary: IncidentSummaryResult = {
          ...modelOut,
          incidentId: hydrated.incidentId,
          confirmedFacts,
          reportedClaims: downgradedClaims,
          relatedReportCount: hydrated.reports.length,
          elephantCountSummary: {
            minReported: countStats.minReported,
            maxReported: countStats.maxReported,
            verifiedCount: countStats.verifiedCount,
            explanation: modelOut.elephantCountSummary.explanation,
          },
          operationalStatus: `${hydrated.status} (${hydrated.verificationStatus ?? (hydrated.verified ? "VERIFIED" : "UNVERIFIED")})`,
          summaryId: `isum-${crypto.randomUUID()}`,
          version,
          triggerReason: hydrated.triggerReason,
          modelName: rawRes.model,
          promptVersion: INCIDENT_SUMMARY_PROMPT_VERSION,
          generatedAt,
          advisoryOnly: true,
        };

        await this.summaryStore.saveSummary(fullSummary);

        return createAISuccessResponse({
          data: fullSummary,
          model: rawRes.model,
          processingTime: Math.max(rawRes.processingTime, Date.now() - startedAt),
          requestId,
          status: "COMPLETED",
        });
      },
    });
  }

  async getLatestSummary(
    incidentId: string,
  ): Promise<IncidentSummaryResult | null> {
    return this.summaryStore.getLatestByIncidentId(incidentId);
  }

  async listSummaryHistory(
    incidentId: string,
  ): Promise<IncidentSummaryResult[]> {
    return this.summaryStore.listByIncidentId(incidentId);
  }
}
