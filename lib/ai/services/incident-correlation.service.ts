import type { AiCommanderSpatialContract } from "@/src/contracts/ai.contract";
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

export interface IncidentCorrelationServiceDeps extends BaseAIServiceDeps {
  spatialContract?: AiCommanderSpatialContract;
}

/**
 * Service 6: Incident Correlation Service
 * Links incoming sightings to active incidents/spatial clusters for officer review.
 */
export class IncidentCorrelationService {
  constructor(private readonly deps: IncidentCorrelationServiceDeps) {}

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
}

