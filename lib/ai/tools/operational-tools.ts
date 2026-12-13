import { z } from "zod";
import type { OperationalDataPort, RecommendationStorePort } from "@/lib/commander";
import {
  AffectedSettlementSchema,
} from "@/lib/commander/schemas/recommendations";
import {
  CoordinatesSchema,
  NonEmptyIdSchema,
  PriorityLevelSchema,
  type PriorityLevel,
} from "@/lib/commander/schemas/shared";
import type { AiCommanderSpatialContract } from "@/src/contracts/ai.contract";
import {
  assertDivisionAccess,
  ControlledToolRegistry,
  type ToolCallerContext,
} from "./controlled-tool-registry";

const AUTHORIZED_ROLES = ["OFFICER", "ADMIN"] as const;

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
  if (distanceKm <= 2) baseTier = 3;
  else if (distanceKm <= 5) baseTier = 2;
  else if (distanceKm <= 10) baseTier = 1;
  else baseTier = 0;

  const highDensityNearby =
    distanceKm <= 5 && (estimatedPopulation ?? 0) >= 1000;
  if (incidentPriority === "CRITICAL" && distanceKm <= 5 && baseTier < 3) {
    baseTier += 1;
  } else if (highDensityNearby && baseTier < 3) {
    baseTier += 1;
  }

  const levels: PriorityLevel[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
  const exposureLevel = levels[Math.min(baseTier, 3)]!;
  return {
    exposureLevel,
    exposureNotes: `Deterministic distance=${distanceKm}km, incidentPriority=${incidentPriority}${
      estimatedPopulation !== undefined
        ? `, estimatedPopulation=${estimatedPopulation}`
        : ""
    }`,
  };
}

export interface ControlledOperationalToolsDeps {
  operationalData: OperationalDataPort;
  recommendationStore?: RecommendationStorePort;
  listPreviousPlans?: (incidentId: string) => Promise<unknown[]>;
  spatialContract?: AiCommanderSpatialContract;
  /** Optional resolver mapping an incidentId to its owning divisionId for strict division isolation. */
  resolveIncidentDivision?: (incidentId: string) => Promise<string | null>;
  toolTimeoutMs?: number;
}

async function assertIncidentDivisionAccess(
  incidentId: string,
  caller: ToolCallerContext,
  deps: ControlledOperationalToolsDeps,
): Promise<void> {
  if (deps.resolveIncidentDivision) {
    const ownerDivision = await deps.resolveIncidentDivision(incidentId);
    if (ownerDivision) {
      assertDivisionAccess(caller, ownerDivision);
      return;
    }
  }
  if (deps.spatialContract) {
    const ctx = await deps.spatialContract
      .getIncidentSpatialContext(incidentId)
      .catch(() => null);
    if (ctx?.incident.divisionId) {
      assertDivisionAccess(caller, ctx.incident.divisionId);
    }
  }
}

/**
 * Registers all 12 approved read-only operational backend tools for Gemini Function Calling.
 */
export function createControlledOperationalToolRegistry(
  deps: ControlledOperationalToolsDeps,
): ControlledToolRegistry {
  const registry = new ControlledToolRegistry({
    defaultTimeoutMs: deps.toolTimeoutMs ?? 5_000,
  });

  // 1. get_active_incidents
  registry.register({
    name: "get_active_incidents",
    description:
      "Retrieve active (non-resolved, non-dismissed) human-elephant conflict incidents scoped to the authorized division.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        divisionId: z.string().trim().min(1).optional(),
      })
      .strict(),
    outputSchema: z.object({
      divisionId: z.string(),
      incidents: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute(input, caller) {
      const divisionId = assertDivisionAccess(caller, input.divisionId);
      const incidents = await deps.operationalData.incidents.listActiveIncidents();
      const filtered: Record<string, unknown>[] = [];
      for (const inc of incidents) {
        if (deps.resolveIncidentDivision) {
          const ownerDiv = await deps.resolveIncidentDivision(inc.incidentId);
          if (ownerDiv && ownerDiv !== divisionId && !(caller.role === "ADMIN" && caller.divisionId === "*")) {
            continue;
          }
        }
        filtered.push(inc as unknown as Record<string, unknown>);
      }
      return {
        divisionId,
        incidents: filtered,
        count: filtered.length,
      };
    },
  });

  // 2. get_related_sightings
  registry.register({
    name: "get_related_sightings",
    description:
      "Retrieve sightings associated with a specific incident ID, including officer verification status.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z.object({ incidentId: NonEmptyIdSchema }).strict(),
    outputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      incidentFound: z.boolean(),
      sightings: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ incidentId }, caller) {
      await assertIncidentDivisionAccess(incidentId, caller, deps);
      const incident = await deps.operationalData.incidents.getIncidentById(incidentId);
      const sightings = await deps.operationalData.sightings.listSightingsByIncident(incidentId);
      return {
        incidentId,
        incidentFound: incident !== null,
        sightings: sightings as unknown as Record<string, unknown>[],
        count: sightings.length,
      };
    },
  });

  // 3. get_incident_details
  registry.register({
    name: "get_incident_details",
    description:
      "Retrieve full details of a specific incident including verification status, priority, location, and spatial context if available.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z.object({ incidentId: NonEmptyIdSchema }).strict(),
    outputSchema: z.object({
      found: z.boolean(),
      incident: z.record(z.string(), z.unknown()).nullable(),
      spatialSummary: z.record(z.string(), z.unknown()).nullable(),
    }),
    async execute({ incidentId }, caller) {
      await assertIncidentDivisionAccess(incidentId, caller, deps);
      const incident = await deps.operationalData.incidents.getIncidentById(incidentId);
      const spatial = deps.spatialContract
        ? await deps.spatialContract.getIncidentSpatialContext(incidentId).catch(() => null)
        : null;
      return {
        found: incident !== null || spatial !== null,
        incident: (incident as unknown as Record<string, unknown>) ?? null,
        spatialSummary: spatial
          ? {
              nearbyVillagesCount: spatial.nearbyVillages.length,
              activeObstructionsCount: spatial.activeObstructions.length,
              clusterStatus: spatial.cluster?.status ?? null,
            }
          : null,
      };
    },
  });

  // 4. get_nearby_villages
  registry.register({
    name: "get_nearby_villages",
    description: "List villages within a given radius (in km, max 100) of coordinates.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        center: CoordinatesSchema,
        radiusKm: z.number().positive().max(100),
        divisionId: z.string().trim().min(1).optional(),
      })
      .strict(),
    outputSchema: z.object({
      villages: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ center, radiusKm, divisionId }, caller) {
      const scopedDivision = assertDivisionAccess(caller, divisionId);
      if (deps.spatialContract) {
        const villages = await deps.spatialContract.getNearbyVillages({
          point: { latitude: center.lat, longitude: center.lng },
          radiusMeters: radiusKm * 1000,
          divisionId: scopedDivision,
        });
        if (villages.length > 0) {
          return {
            villages: villages as unknown as Record<string, unknown>[],
            count: villages.length,
          };
        }
      }
      const villages = await deps.operationalData.villages.listNearbyVillages({
        center,
        radiusKm,
      });
      return {
        villages: villages as unknown as Record<string, unknown>[],
        count: villages.length,
      };
    },
  });

  // 5. get_available_teams
  registry.register({
    name: "get_available_teams",
    description:
      "List patrol teams within the authorized division, defaulting to AVAILABLE status.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        status: PatrolStatusSchema.optional(),
        divisionId: z.string().trim().min(1).optional(),
      })
      .strict(),
    outputSchema: z.object({
      divisionId: z.string(),
      teams: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ status, divisionId }, caller) {
      const scopedDivision = assertDivisionAccess(caller, divisionId);
      const effectiveStatus = status ?? "AVAILABLE";
      const teams = await deps.operationalData.patrols.listPatrolTeams({
        status: effectiveStatus,
      });
      return {
        divisionId: scopedDivision,
        teams: teams as unknown as Record<string, unknown>[],
        count: teams.length,
      };
    },
  });

  // 6. get_team_locations (sensitive GPS guard)
  registry.register({
    name: "get_team_locations",
    description:
      "Retrieve authorized active-duty patrol team locations within the caller's division (off-duty teams excluded; coordinates redacted if sensitive GPS read is disabled).",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        teamIds: z.array(NonEmptyIdSchema).max(25).optional(),
        divisionId: z.string().trim().min(1).optional(),
      })
      .strict(),
    outputSchema: z.object({
      divisionId: z.string(),
      gpsRedacted: z.boolean(),
      locations: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ teamIds, divisionId }, caller) {
      const scopedDivision = assertDivisionAccess(caller, divisionId);
      const locations = await deps.operationalData.patrols.getAuthorizedTeamLocations({
        teamIds,
      });

      const gpsRedacted = caller.allowSensitiveTeamGps === false;
      const sanitized = locations.map((loc) =>
        gpsRedacted
          ? {
              teamId: loc.teamId,
              recordedAt: loc.recordedAt,
              locationRedacted: true,
              reason: "Sensitive GPS coordinates withheld per policy.",
            }
          : (loc as unknown as Record<string, unknown>),
      );

      return {
        divisionId: scopedDivision,
        gpsRedacted,
        locations: sanitized,
        count: sanitized.length,
      };
    },
  });

  // 7. get_route_information
  registry.register({
    name: "get_route_information",
    description:
      "Retrieve known routes, distance, travel estimates, and passability between origin and destination coordinates.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        origin: CoordinatesSchema,
        destination: CoordinatesSchema,
      })
      .strict(),
    outputSchema: z.object({
      routes: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ origin, destination }) {
      const routes = await deps.operationalData.routes.listRoutesBetween({
        origin,
        destination,
      });
      return {
        routes: routes as unknown as Record<string, unknown>[],
        count: routes.length,
      };
    },
  });

  // 8. get_route_obstructions
  registry.register({
    name: "get_route_obstructions",
    description: "List active road/corridor obstructions, optionally filtered by routeId.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        routeId: NonEmptyIdSchema.optional(),
      })
      .strict(),
    outputSchema: z.object({
      obstructions: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ routeId }) {
      const obstructions = await deps.operationalData.routes.listActiveObstructions(
        routeId ? { routeId } : undefined,
      );
      return {
        obstructions: obstructions as unknown as Record<string, unknown>[],
        count: obstructions.length,
      };
    },
  });

  // 9. calculate_exposure
  registry.register({
    name: "calculate_exposure",
    description:
      "Deterministically calculate village exposure levels around an incident within a radius.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        incidentId: NonEmptyIdSchema,
        radiusKm: z.number().positive().max(100).default(10),
      })
      .strict(),
    outputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      incidentPriority: PriorityLevelSchema,
      radiusKm: z.number().positive(),
      affectedSettlements: z.array(AffectedSettlementSchema),
      totalVillagesExposed: z.number().int().nonnegative(),
      highestExposureLevel: PriorityLevelSchema.nullable(),
    }),
    async execute({ incidentId, radiusKm }, caller) {
      await assertIncidentDivisionAccess(incidentId, caller, deps);
      const incident = await deps.operationalData.incidents.getIncidentById(incidentId);
      if (!incident) {
        throw new Error(`Incident "${incidentId}" was not found.`);
      }
      const villages = await deps.operationalData.villages.listNearbyVillages({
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
      const affectedSettlements = villages.map((village) => {
        const distanceKm = village.distanceKmFromIncident ?? radiusKm;
        const { exposureLevel, exposureNotes } = computeDeterministicExposure({
          distanceKm,
          incidentPriority: incident.priority,
          estimatedPopulation: village.estimatedPopulation,
        });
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
        highestExposureLevel,
      };
    },
  });

  // 10. get_incident_timeline
  registry.register({
    name: "get_incident_timeline",
    description: "Retrieve chronological operational timeline entries for an incident.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z.object({ incidentId: NonEmptyIdSchema }).strict(),
    outputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      entries: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ incidentId }, caller) {
      await assertIncidentDivisionAccess(incidentId, caller, deps);
      const entries = await deps.operationalData.timelines.getIncidentTimeline(incidentId);
      return {
        incidentId,
        entries: entries as unknown as Record<string, unknown>[],
        count: entries.length,
      };
    },
  });

  // 11. get_previous_ai_plans
  registry.register({
    name: "get_previous_ai_plans",
    description:
      "Retrieve previous AI Commander recommendations and review statuses for an incident.",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z.object({ incidentId: NonEmptyIdSchema }).strict(),
    outputSchema: z.object({
      incidentId: NonEmptyIdSchema,
      plans: z.array(z.record(z.string(), z.unknown())),
      count: z.number().int().nonnegative(),
    }),
    async execute({ incidentId }, caller) {
      await assertIncidentDivisionAccess(incidentId, caller, deps);
      const commanderPlans = deps.listPreviousPlans
        ? await deps.listPreviousPlans(incidentId).catch(() => [])
        : [];
      const legacyPlans = deps.recommendationStore
        ? await deps.recommendationStore
            .listRecommendationsByIncident(incidentId)
            .catch(() => [])
        : [];
      const plans = [...commanderPlans, ...legacyPlans];
      return {
        incidentId,
        plans: plans as unknown as Record<string, unknown>[],
        count: plans.length,
      };
    },
  });

  // 12. get_division_operational_status
  registry.register({
    name: "get_division_operational_status",
    description:
      "Retrieve division-wide operational readiness summary (active incidents, patrol team counts by status, active obstructions).",
    readOnly: true,
    allowedRoles: AUTHORIZED_ROLES,
    inputSchema: z
      .object({
        divisionId: z.string().trim().min(1).optional(),
      })
      .strict(),
    outputSchema: z.object({
      divisionId: z.string(),
      activeIncidentCount: z.number().int().nonnegative(),
      availableTeamCount: z.number().int().nonnegative(),
      totalTeamCount: z.number().int().nonnegative(),
      activeObstructionCount: z.number().int().nonnegative(),
      advisoryOnly: z.literal(true),
    }),
    async execute({ divisionId }, caller) {
      const scopedDivision = assertDivisionAccess(caller, divisionId);
      const [incidents, allTeams, obstructions] = await Promise.all([
        deps.operationalData.incidents.listActiveIncidents(),
        deps.operationalData.patrols.listPatrolTeams(),
        deps.operationalData.routes.listActiveObstructions(),
      ]);

      return {
        divisionId: scopedDivision,
        activeIncidentCount: incidents.length,
        availableTeamCount: allTeams.filter((t) => t.status === "AVAILABLE").length,
        totalTeamCount: allTeams.length,
        activeObstructionCount: obstructions.length,
        advisoryOnly: true as const,
      };
    },
  });

  return registry;
}

