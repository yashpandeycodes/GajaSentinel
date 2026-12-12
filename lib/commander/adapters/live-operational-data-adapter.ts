import { haversineDistanceMeters } from "@/src/contracts/geo-math";
import { findSegmentObstructions } from "@/src/adapters/routing/routing-provider";
import type { OperationalDataPort } from "../ports/operational-data";

async function getPrisma() {
  const mod = await import("@/lib/prisma");
  return mod.prisma;
}
import type {
  AuthorizedTeamLocation,
  IncidentRecord,
  IncidentTimelineEntry,
  PatrolAvailabilityStatus,
  PatrolTeamRecord,
  RouteObstructionRecord,
  RouteRecord,
  SightingRecord,
  VillageRecord,
} from "../types";
import { calculateDistanceKm } from "./mock/operational-data-adapter";

function mapRiskToPriority(riskLevel: string): IncidentRecord["priority"] {
  switch (riskLevel) {
    case "CRITICAL":
      return "CRITICAL";
    case "HIGH":
      return "HIGH";
    case "MEDIUM":
      return "MEDIUM";
    default:
      return "LOW";
  }
}

function mapResponderStatus(status: string): PatrolAvailabilityStatus {
  switch (status) {
    case "AVAILABLE":
      return "AVAILABLE";
    case "EN_ROUTE":
      return "EN_ROUTE";
    case "ON_SITE":
      return "ON_SCENE";
    case "OFF_DUTY":
      return "OFF_DUTY";
    default:
      return "UNAVAILABLE";
  }
}

function mapPrismaIncidentToCommander(row: {
  id: string;
  title: string;
  description: string | null;
  riskLevel: string;
  status: string;
  latitude: number;
  longitude: number;
  verifiedById: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): IncidentRecord {
  const base = {
    incidentId: row.id,
    title: row.title,
    description: row.description ?? "",
    priority: mapRiskToPriority(row.riskLevel),
    location: { lat: row.latitude, lng: row.longitude },
    reportedAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };

  if (row.status === "RESOLVED" || row.status === "CLOSED") {
    return {
      ...base,
      verificationStatus: "RESOLVED",
      verifiedByOfficerId: row.verifiedById ?? undefined,
      verifiedAt: row.verifiedAt?.toISOString(),
    };
  }

  if (
    row.verifiedById &&
    row.verifiedAt &&
    ["VERIFIED", "RESPONSE_PLANNED", "RESPONDING", "ESCALATED"].includes(
      row.status,
    )
  ) {
    return {
      ...base,
      verificationStatus: "OFFICER_VERIFIED",
      verifiedByOfficerId: row.verifiedById,
      verifiedAt: row.verifiedAt.toISOString(),
    };
  }

  return {
    ...base,
    verificationStatus: "UNVERIFIED_REPORT",
  };
}

interface PostGisVillageRow {
  id: string;
  name: string;
  population: number;
  latitude: number;
  longitude: number;
  distance_meters: number;
}

interface PostGisObstructionRow {
  id: string;
  description: string;
  severity: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  reported_at: Date;
}

/**
 * Live read-only OperationalDataPort backed by Member 2's Prisma/Supabase DB
 * and Member 3's PostGIS spatial queries (`villages`, `road_obstructions`).
 */
export function createLiveOperationalDataAdapter(): OperationalDataPort {
  return {
    incidents: {
      async getIncidentById(incidentId) {
        const prisma = await getPrisma();
        const inc = await prisma.incident.findUnique({
          where: { id: incidentId },
        });
        return inc ? mapPrismaIncidentToCommander(inc) : null;
      },

      async listActiveIncidents() {
        const prisma = await getPrisma();
        const rows = await prisma.incident.findMany({
          where: {
            status: {
              notIn: ["RESOLVED", "CLOSED"],
            },
          },
          orderBy: { updatedAt: "desc" },
          take: 50,
        });
        return rows.map(mapPrismaIncidentToCommander);
      },
    },

    sightings: {
      async listSightingsByIncident(incidentId) {
        const prisma = await getPrisma();
        const rows = await prisma.sightingReport.findMany({
          where: { incidentId },
          orderBy: { observedAt: "desc" },
          include: {
            incident: { select: { verifiedById: true } },
          },
        });

        return rows.map((row): SightingRecord => {
          const base = {
            sightingId: row.id,
            incidentId: row.incidentId ?? undefined,
            location: { lat: row.latitude, lng: row.longitude },
            herdSizeEstimate: row.elephantCount ?? undefined,
            behaviorNotes: row.description,
            observedAt: row.observedAt.toISOString(),
            sourceType: "CITIZEN_REPORT" as const,
          };

          if (row.status === "VERIFIED" && row.incident?.verifiedById) {
            return {
              ...base,
              verifiedByOfficer: true,
              verifiedByOfficerId: row.incident.verifiedById,
            };
          }

          return {
            ...base,
            verifiedByOfficer: false,
          };
        });
      },
    },

    villages: {
      async listNearbyVillages({ center, radiusKm }) {
        try {
          const prisma = await getPrisma();
          const radiusMeters = radiusKm * 1000;
          const rows = await prisma.$queryRaw<PostGisVillageRow[]>`
            SELECT
              v.id,
              v.name,
              v.population,
              ST_Y(v.center::geometry) AS latitude,
              ST_X(v.center::geometry) AS longitude,
              ST_Distance(v.center, ST_SetSRID(ST_MakePoint(${center.lng}, ${center.lat}), 4326)::geography) AS distance_meters
            FROM villages v
            WHERE ST_DWithin(v.center, ST_SetSRID(ST_MakePoint(${center.lng}, ${center.lat}), 4326)::geography, ${radiusMeters})
            ORDER BY distance_meters ASC
            LIMIT 20
          `;

          return rows.map(
            (v): VillageRecord => ({
              villageId: v.id,
              name: v.name,
              location: { lat: Number(v.latitude), lng: Number(v.longitude) },
              estimatedPopulation: Number(v.population),
              distanceKmFromIncident: Number(
                (Number(v.distance_meters) / 1000).toFixed(2),
              ),
            }),
          );
        } catch {
          // Graceful fallback if PostGIS `villages` table has not been seeded yet
          return [];
        }
      },
    },

    patrols: {
      async listPatrolTeams(params) {
        const prisma = await getPrisma();
        const rows = await prisma.responderProfile.findMany({
          where: {
            user: { isActive: true, role: "RESPONDER" },
          },
          include: {
            user: { select: { name: true } },
            assignments: {
              where: {
                status: {
                  in: ["PENDING", "ACCEPTED", "EN_ROUTE", "ON_SITE"],
                },
              },
              take: 1,
              orderBy: { createdAt: "desc" },
            },
          },
        });

        const mapped: PatrolTeamRecord[] = rows.map((r) => ({
          teamId: r.id,
          callSign: `${r.user.name} (${r.division ?? "Odisha Forest Division"})`,
          status: mapResponderStatus(r.status),
          memberCount: 4,
          capabilities: r.designation ? [r.designation] : ["Field Patrol"],
          assignedIncidentId: r.assignments[0]?.incidentId,
        }));

        if (params?.status) {
          return mapped.filter((t) => t.status === params.status);
        }
        return mapped;
      },

      async getAuthorizedTeamLocations({ teamIds }) {
        const prisma = await getPrisma();
        const rows = await prisma.responderProfile.findMany({
          where: {
            ...(teamIds && teamIds.length > 0 ? { id: { in: teamIds } } : {}),
            currentLatitude: { not: null },
            currentLongitude: { not: null },
          },
        });

        return rows
          .filter(
            (r) =>
              r.currentLatitude !== null && r.currentLongitude !== null,
          )
          .map(
            (r): AuthorizedTeamLocation => ({
              teamId: r.id,
              location: {
                lat: r.currentLatitude!,
                lng: r.currentLongitude!,
              },
              recordedAt: (r.lastLocationAt ?? r.updatedAt).toISOString(),
              authorizedForCommanderRead: true,
            }),
          );
      },
    },

    routes: {
      async listRoutesBetween({ origin, destination }) {
        const distanceKm = calculateDistanceKm(origin, destination);
        const estimatedTravelMinutes = Math.max(
          1,
          Math.round((distanceKm / 35) * 60),
        );

        const activeObstructions = await this.listActiveObstructions();
        const obstructionRecords = activeObstructions
          .filter((o) => o.location !== undefined)
          .map((o) => ({
            id: o.obstructionId,
            divisionId: "all",
            reportedByUserId: "system",
            description: o.reason,
            severity: (o.severity === "IMPASSABLE"
              ? "blocking"
              : o.severity === "MAJOR"
                ? "high"
                : "medium") as "blocking" | "high" | "medium",
            location: {
              latitude: o.location!.lat,
              longitude: o.location!.lng,
            },
            radiusMeters: 250,
            isActive: true,
            reportedAt: o.reportedAt,
          }));

        const hits = findSegmentObstructions(
          { latitude: origin.lat, longitude: origin.lng },
          { latitude: destination.lat, longitude: destination.lng },
          obstructionRecords,
        );
        const hitSet = new Set(hits);
        const matchedObstructions = activeObstructions.filter((o) =>
          hitSet.has(o.obstructionId),
        );

        const passability =
          matchedObstructions.some((o) => o.severity === "IMPASSABLE")
            ? "OBSTRUCTED"
            : matchedObstructions.length > 0
              ? "RESTRICTED"
              : "CLEAR";

        return [
          {
            routeId: `straight-line-${Math.round(haversineDistanceMeters({ latitude: origin.lat, longitude: origin.lng }, { latitude: destination.lat, longitude: destination.lng }))}`,
            name: "Approximate straight-line approach (no external road routing API configured)",
            origin,
            destination,
            estimatedTravelMinutes,
            distanceKm,
            passability,
            obstructions: matchedObstructions,
          } satisfies RouteRecord,
        ];
      },

      async listActiveObstructions() {
        try {
          const prisma = await getPrisma();
          const rows = await prisma.$queryRaw<PostGisObstructionRow[]>`
            SELECT
              id,
              description,
              severity,
              ST_Y(location::geometry) AS latitude,
              ST_X(location::geometry) AS longitude,
              radius_meters,
              reported_at
            FROM road_obstructions
            WHERE is_active = TRUE
            ORDER BY reported_at DESC
            LIMIT 25
          `;
          return rows.map(
            (r): RouteObstructionRecord => ({
              obstructionId: r.id,
              routeId: "division-road-network",
              reason: r.description,
              severity:
                r.severity === "blocking"
                  ? "IMPASSABLE"
                  : r.severity === "high"
                    ? "MAJOR"
                    : "MINOR",
              reportedAt: new Date(r.reported_at).toISOString(),
              location: { lat: Number(r.latitude), lng: Number(r.longitude) },
            }),
          );
        } catch {
          return [];
        }
      },
    },

    timelines: {
      async getIncidentTimeline(incidentId) {
        const prisma = await getPrisma();
        const inc = await prisma.incident.findUnique({
          where: { id: incidentId },
          include: {
            reports: { orderBy: { createdAt: "asc" } },
            assignments: { orderBy: { createdAt: "asc" } },
          },
        });
        if (!inc) return [];

        const entries: IncidentTimelineEntry[] = [
          {
            entryId: `inc-create-${inc.id}`,
            incidentId: inc.id,
            timestamp: inc.createdAt.toISOString(),
            category: "REPORT",
            summary: `Incident logged: ${inc.title}`,
          },
        ];

        for (const r of inc.reports) {
          entries.push({
            entryId: `rep-${r.id}`,
            incidentId: inc.id,
            timestamp: r.observedAt.toISOString(),
            category: "SIGHTING",
            summary: `Citizen sighting (${r.village ?? "Odisha"}): ${r.description}`,
          });
        }

        if (inc.verifiedAt) {
          entries.push({
            entryId: `inc-verify-${inc.id}`,
            incidentId: inc.id,
            timestamp: inc.verifiedAt.toISOString(),
            category: "VERIFICATION",
            summary: "Incident verified by Forest Officer.",
            actorId: inc.verifiedById ?? undefined,
          });
        }

        for (const a of inc.assignments) {
          entries.push({
            entryId: `asg-${a.id}`,
            incidentId: inc.id,
            timestamp: a.createdAt.toISOString(),
            category: "PATROL",
            summary: `Patrol unit assigned (${a.status}).`,
            actorId: a.assignedById,
          });
        }

        return entries.sort(
          (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp),
        );
      },
    },
  };
}
