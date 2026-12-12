import { z } from "zod";
import type { OperationalDataPort } from "../ports/operational-data";
import {
  AffectedSettlementSchema,
  CommunityAlertDraftSchema,
  PatrolAssignmentProposalSchema,
} from "../schemas/recommendations";
import {
  CoordinatesSchema,
  NonEmptyIdSchema,
  NonEmptyTextSchema,
  PriorityLevelSchema,
  type PriorityLevel,
} from "../schemas/shared";
import { ToolRegistry } from "./registry";

const PatrolStatusSchema = z.enum([
  "AVAILABLE",
  "EN_ROUTE",
  "ON_SCENE",
  "OFF_DUTY",
  "UNAVAILABLE",
]);

function computeDeterministicExposure(params: {
  distanceKm: number;
  incidentPriority: PriorityLevel;
  estimatedPopulation?: number;
}): { exposureLevel: PriorityLevel; exposureNotes: string } {
  const { distanceKm, incidentPriority, estimatedPopulation } = params;

  let baseTier: number;
  if (distanceKm <= 2) {
    baseTier = 3; // CRITICAL
  } else if (distanceKm <= 5) {
    baseTier = 2; // HIGH
  } else if (distanceKm <= 10) {
    baseTier = 1; // MEDIUM
  } else {
    baseTier = 0; // LOW
  }

  const highDensityNearby =
    distanceKm <= 5 && (estimatedPopulation ?? 0) >= 1000;
  if (incidentPriority === "CRITICAL" && distanceKm <= 5 && baseTier < 3) {
    baseTier += 1;
  } else if (highDensityNearby && baseTier < 3) {
    baseTier += 1;
  }

  const levels: PriorityLevel[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  const exposureLevel = levels[Math.min(baseTier, 3)];
  const exposureNotes = `Deterministic distance=${distanceKm}km, incidentPriority=${incidentPriority}${
    estimatedPopulation !== undefined
      ? `, estimatedPopulation=${estimatedPopulation}`
      : ""
  }`;

  return { exposureLevel, exposureNotes };
}

/**
 * Builds the controlled Commander tool registry backed by `OperationalDataPort`.
 * All operational data tools are read-only; recommendation/alert tools are draft-only
 * and always preserve `requiresOfficerApproval: true`.
 */
export function createCommanderToolRegistry(
  operationalData: OperationalDataPort,
): ToolRegistry {
  const registry = new ToolRegistry();

  registry.register({
    name: "get_active_incidents",
    description:
      "Retrieve all currently active (non-resolved, non-dismissed) human-elephant conflict incidents.",
    inputSchema: z.object({}).strict(),
    outputSchema: z.object({
      incidents: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute() {
      const incidents = await operationalData.incidents.listActiveIncidents();
      return {
        incidents: incidents as unknown as Record<string, unknown>[],
        count: incidents.length,
      };
    },
  });

  registry.register({
    name: "get_related_sightings",
    description:
      "Retrieve sightings associated with a specific incident ID, including officer verification status.",
    inputSchema: z.object({
      incidentId: NonEmptyIdSchema,
    }),
    outputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      incidentFound: z.boolean(),
      sightings: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ incidentId }) {
      const incident =
        await operationalData.incidents.getIncidentById(incidentId);
      const sightings =
        await operationalData.sightings.listSightingsByIncident(incidentId);
      return {
        incidentId,
        incidentFound: incident !== null,
        sightings: sightings as unknown as Record<string, unknown>[],
        count: sightings.length,
      };
    },
  });

  registry.register({
    name: "get_nearby_villages",
    description:
      "List villages within a given radius (in km) of a coordinate point.",
    inputSchema: z.object({
      center: CoordinatesSchema,
      radiusKm: z.number().positive().max(100),
    }),
    outputSchema: z.object({
      villages: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ center, radiusKm }) {
      const villages = await operationalData.villages.listNearbyVillages({
        center,
        radiusKm,
      });
      return {
        villages: villages as unknown as Record<string, unknown>[],
        count: villages.length,
      };
    },
  });

  registry.register({
    name: "get_available_teams",
    description:
      "List patrol teams, defaulting to AVAILABLE status unless another status filter is provided.",
    inputSchema: z.object({
      status: PatrolStatusSchema.optional(),
    }),
    outputSchema: z.object({
      teams: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ status }) {
      const teams = await operationalData.patrols.listPatrolTeams({
        status: status ?? "AVAILABLE",
      });
      return {
        teams: teams as unknown as Record<string, unknown>[],
        count: teams.length,
      };
    },
  });

  registry.register({
    name: "get_team_locations",
    description:
      "Retrieve authorized patrol team locations for the specified team IDs (or all authorized teams if omitted).",
    inputSchema: z.object({
      teamIds: z.array(NonEmptyIdSchema).optional(),
    }),
    outputSchema: z.object({
      locations: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ teamIds }) {
      const locations =
        await operationalData.patrols.getAuthorizedTeamLocations({ teamIds });
      return {
        locations: locations as unknown as Record<string, unknown>[],
        count: locations.length,
      };
    },
  });

  registry.register({
    name: "get_route_information",
    description:
      "Retrieve available routes, travel times, and passability between origin and destination coordinates.",
    inputSchema: z.object({
      origin: CoordinatesSchema,
      destination: CoordinatesSchema,
    }),
    outputSchema: z.object({
      routes: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ origin, destination }) {
      const routes = await operationalData.routes.listRoutesBetween({
        origin,
        destination,
      });
      return {
        routes: routes as unknown as Record<string, unknown>[],
        count: routes.length,
      };
    },
  });

  registry.register({
    name: "get_route_obstructions",
    description:
      "List active route obstructions, optionally filtered by routeId.",
    inputSchema: z.object({
      routeId: NonEmptyIdSchema.optional(),
    }),
    outputSchema: z.object({
      obstructions: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ routeId }) {
      const obstructions = await operationalData.routes.listActiveObstructions({
        routeId,
      });
      return {
        obstructions: obstructions as unknown as Record<string, unknown>[],
        count: obstructions.length,
      };
    },
  });

  registry.register({
    name: "get_incident_timeline",
    description:
      "Retrieve chronological timeline entries for a specific incident ID.",
    inputSchema: z.object({
      incidentId: NonEmptyIdSchema,
    }),
    outputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      incidentFound: z.boolean(),
      entries: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ incidentId }) {
      const incident =
        await operationalData.incidents.getIncidentById(incidentId);
      const entries =
        await operationalData.timelines.getIncidentTimeline(incidentId);
      return {
        incidentId,
        incidentFound: incident !== null,
        entries: entries as unknown as Record<string, unknown>[],
        count: entries.length,
      };
    },
  });

  registry.register({
    name: "calculate_exposure",
    description:
      "Deterministically calculate village exposure levels around an incident within a radius.",
    inputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      radiusKm: z.number().positive().max(100).default(10),
    }),
    outputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      incidentPriority: PriorityLevelSchema,
      radiusKm: z.number().positive(),
      affectedSettlements: z.array(AffectedSettlementSchema),
      totalVillagesExposed: z.number().int().nonnegative(),
      totalEstimatedPopulationExposed: z.number().int().nonnegative(),
      highestExposureLevel: PriorityLevelSchema.nullable(),
    }),
    async execute({ incidentId, radiusKm }) {
      const incident =
        await operationalData.incidents.getIncidentById(incidentId);
      if (!incident) {
        throw new Error(`Incident "${incidentId}" was not found.`);
      }

      const villages = await operationalData.villages.listNearbyVillages({
        center: incident.location,
        radiusKm,
      });

      const priorityRank: Record<PriorityLevel, number> = {
        LOW: 0,
        MEDIUM: 1,
        HIGH: 2,
        CRITICAL: 3,
      };

      let highestExposureLevel: PriorityLevel | null = null;
      let totalEstimatedPopulationExposed = 0;

      const affectedSettlements = villages.map((village) => {
        const distanceKm = village.distanceKmFromIncident ?? radiusKm;
        const { exposureLevel, exposureNotes } = computeDeterministicExposure({
          distanceKm,
          incidentPriority: incident.priority,
          estimatedPopulation: village.estimatedPopulation,
        });

        totalEstimatedPopulationExposed += village.estimatedPopulation ?? 0;
        if (
          highestExposureLevel === null ||
          priorityRank[exposureLevel] > priorityRank[highestExposureLevel]
        ) {
          highestExposureLevel = exposureLevel;
        }

        return {
          villageId: village.villageId,
          name: village.name,
          distanceKm,
          exposureLevel,
          exposureNotes,
        };
      });

      return {
        incidentId,
        incidentPriority: incident.priority,
        radiusKm,
        affectedSettlements,
        totalVillagesExposed: affectedSettlements.length,
        totalEstimatedPopulationExposed,
        highestExposureLevel,
      };
    },
  });

  registry.register({
    name: "recommend_patrol_assignment",
    description:
      "Create a draft patrol assignment proposal requiring officer approval. Does not assign or dispatch teams.",
    inputSchema: z.object({
      teamId: NonEmptyIdSchema,
      objective: NonEmptyTextSchema,
      rationale: NonEmptyTextSchema,
      recommendedRouteId: NonEmptyIdSchema.optional(),
      estimatedEtaMinutes: z.number().nonnegative().optional(),
    }),
    outputSchema: z.object({
      draftOnly: z.literal(true),
      proposal: PatrolAssignmentProposalSchema,
    }),
    async execute({
      teamId,
      objective,
      rationale,
      recommendedRouteId,
      estimatedEtaMinutes,
    }) {
      const teams = await operationalData.patrols.listPatrolTeams();
      const team = teams.find((t) => t.teamId === teamId);
      if (!team) {
        throw new Error(`Patrol team "${teamId}" was not found.`);
      }

      return {
        draftOnly: true as const,
        proposal: {
          proposalId: `prop-${teamId}-${Date.now()}`,
          teamId: team.teamId,
          callSign: team.callSign,
          recommendedRouteId,
          estimatedEtaMinutes,
          objective,
          rationale,
          requiresOfficerApproval: true as const,
        },
      };
    },
  });

  registry.register({
    name: "generate_alert_draft",
    description:
      "Create a draft community alert requiring officer approval. Does not publish or send alerts.",
    inputSchema: z.object({
      targetVillageIds: z.array(NonEmptyIdSchema).min(1),
      severity: PriorityLevelSchema,
      headline: NonEmptyTextSchema,
      messageBody: NonEmptyTextSchema,
      safetyInstructions: z.array(NonEmptyTextSchema),
    }),
    outputSchema: z.object({
      draftOnly: z.literal(true),
      alertDraft: CommunityAlertDraftSchema,
    }),
    async execute({
      targetVillageIds,
      severity,
      headline,
      messageBody,
      safetyInstructions,
    }) {
      return {
        draftOnly: true as const,
        alertDraft: {
          draftId: `alert-draft-${Date.now()}`,
          targetVillageIds,
          severity,
          headline,
          messageBody,
          safetyInstructions,
          requiresOfficerApproval: true as const,
        },
      };
    },
  });

  return registry;
}
