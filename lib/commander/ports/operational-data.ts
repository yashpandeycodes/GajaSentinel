import type {
  AuthorizedTeamLocation,
  Coordinates,
  IncidentRecord,
  IncidentTimelineEntry,
  PatrolAvailabilityStatus,
  PatrolTeamRecord,
  RouteObstructionRecord,
  RouteRecord,
  SightingRecord,
  VillageRecord,
} from "../types";

/**
 * Controlled, read-only operational data ports.
 *
 * The AI Commander accesses operational context exclusively through these
 * interfaces—never via direct database connections or raw queries.
 */
export interface IncidentQueryPort {
  getIncidentById(incidentId: string): Promise<IncidentRecord | null>;
  listActiveIncidents(): Promise<IncidentRecord[]>;
}

export interface SightingQueryPort {
  listSightingsByIncident(incidentId: string): Promise<SightingRecord[]>;
}

export interface VillageQueryPort {
  listNearbyVillages(params: {
    center: Coordinates;
    radiusKm: number;
  }): Promise<VillageRecord[]>;
}

export interface PatrolQueryPort {
  listPatrolTeams(params?: {
    status?: PatrolAvailabilityStatus;
  }): Promise<PatrolTeamRecord[]>;
  getAuthorizedTeamLocations(params: {
    teamIds?: string[];
  }): Promise<AuthorizedTeamLocation[]>;
}

export interface RouteQueryPort {
  listRoutesBetween(params: {
    origin: Coordinates;
    destination: Coordinates;
  }): Promise<RouteRecord[]>;
  listActiveObstructions(params?: {
    routeId?: string;
  }): Promise<RouteObstructionRecord[]>;
}

export interface TimelineQueryPort {
  getIncidentTimeline(incidentId: string): Promise<IncidentTimelineEntry[]>;
}

export interface OperationalDataPort {
  incidents: IncidentQueryPort;
  sightings: SightingQueryPort;
  villages: VillageQueryPort;
  patrols: PatrolQueryPort;
  routes: RouteQueryPort;
  timelines: TimelineQueryPort;
}
