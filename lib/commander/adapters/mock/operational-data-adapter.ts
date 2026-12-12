import type { OperationalDataPort } from "../../ports/operational-data";
import type { Coordinates, VillageRecord } from "../../types";
import {
  MOCK_AUTHORIZED_TEAM_LOCATIONS,
  MOCK_INCIDENTS,
  MOCK_OBSTRUCTIONS,
  MOCK_PATROL_TEAMS,
  MOCK_ROUTES,
  MOCK_SIGHTINGS,
  MOCK_TIMELINES,
  MOCK_VILLAGES,
} from "./data";

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Computes great-circle distance in kilometers between two coordinates.
 */
export function calculateDistanceKm(a: Coordinates, b: Coordinates): number {
  const earthRadiusKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  return Number((2 * earthRadiusKm * Math.asin(Math.sqrt(h))).toFixed(2));
}

/**
 * Creates a read-only in-memory mock implementation of `OperationalDataPort`.
 * Returns cloned records so callers cannot mutate the underlying mock state.
 */
export function createMockOperationalDataAdapter(): OperationalDataPort {
  return {
    incidents: {
      async getIncidentById(incidentId) {
        const found = MOCK_INCIDENTS.find(
          (inc) => inc.incidentId === incidentId,
        );
        return found ? clone(found) : null;
      },

      async listActiveIncidents() {
        return clone(
          MOCK_INCIDENTS.filter(
            (inc) =>
              inc.verificationStatus !== "RESOLVED" &&
              inc.verificationStatus !== "DISMISSED",
          ),
        );
      },
    },

    sightings: {
      async listSightingsByIncident(incidentId) {
        return clone(
          MOCK_SIGHTINGS.filter((sight) => sight.incidentId === incidentId),
        );
      },
    },

    villages: {
      async listNearbyVillages({ center, radiusKm }) {
        const nearby: VillageRecord[] = [];
        for (const village of MOCK_VILLAGES) {
          const distanceKm = calculateDistanceKm(center, village.location);
          if (distanceKm <= radiusKm) {
            nearby.push({
              ...clone(village),
              distanceKmFromIncident: distanceKm,
            });
          }
        }
        return nearby.sort(
          (a, b) =>
            (a.distanceKmFromIncident ?? 0) - (b.distanceKmFromIncident ?? 0),
        );
      },
    },

    patrols: {
      async listPatrolTeams(params) {
        if (params?.status) {
          return clone(
            MOCK_PATROL_TEAMS.filter((team) => team.status === params.status),
          );
        }
        return clone([...MOCK_PATROL_TEAMS]);
      },

      async getAuthorizedTeamLocations({ teamIds }) {
        const filtered = MOCK_AUTHORIZED_TEAM_LOCATIONS.filter(
          (loc) =>
            loc.authorizedForCommanderRead &&
            (!teamIds || teamIds.length === 0 || teamIds.includes(loc.teamId)),
        );
        return clone(filtered);
      },
    },

    routes: {
      async listRoutesBetween({ origin, destination }) {
        const maxEndpointOffsetKm = 15;
        const matching = MOCK_ROUTES.filter((route) => {
          const originDist = calculateDistanceKm(origin, route.origin);
          const destDist = calculateDistanceKm(destination, route.destination);
          return (
            originDist <= maxEndpointOffsetKm &&
            destDist <= maxEndpointOffsetKm
          );
        });
        return clone(matching);
      },

      async listActiveObstructions(params) {
        if (params?.routeId) {
          return clone(
            MOCK_OBSTRUCTIONS.filter((obs) => obs.routeId === params.routeId),
          );
        }
        return clone([...MOCK_OBSTRUCTIONS]);
      },
    },

    timelines: {
      async getIncidentTimeline(incidentId) {
        return clone(
          MOCK_TIMELINES.filter((entry) => entry.incidentId === incidentId),
        );
      },
    },
  };
}
