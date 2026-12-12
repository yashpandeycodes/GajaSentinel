import type { AppEnv } from '../config/env';
import type {
  AiCommanderSpatialContract,
  IncidentSpatialContext,
  PatrolCandidateScore,
} from '../contracts/ai.contract';
import type {
  GeoPoint,
  GeospatialRepositoryPort,
  PersistencePort,
  ResponderRecord,
  VillageRecord,
} from '../contracts/persistence.contract';
import type { OperationalStateStore } from '../contracts/redis.contract';
import type { SpatialClusteringService } from '../geo/spatial-clustering';
import type { PatrolSuitabilityEngine } from '../patrol/suitability-engine';

export interface AiSpatialServiceDeps {
  env: AppEnv;
  persistence: PersistencePort;
  geospatialRepo: GeospatialRepositoryPort;
  stateStore: OperationalStateStore;
  suitabilityEngine: PatrolSuitabilityEngine;
  clusteringService?: SpatialClusteringService;
}

/**
 * Read-only spatial and patrol intelligence facade for Member 4 (Gemini AI Commander).
 * Never mutates assignments, incidents, or users directly.
 */
export class AiSpatialService implements AiCommanderSpatialContract {
  constructor(private readonly deps: AiSpatialServiceDeps) {}

  async getAvailableResponders(divisionId: string): Promise<ResponderRecord[]> {
    const [teams, latestLocations, presenceList] = await Promise.all([
      this.deps.geospatialRepo.findDivisionTeams(divisionId),
      this.deps.stateStore.listLatestLocationsForDivision(divisionId),
      this.deps.stateStore.listDivisionPresence(divisionId),
    ]);

    const locMap = new Map(latestLocations.map((l) => [l.responderId, l]));
    const presenceMap = new Map(presenceList.map((p) => [p.responderId, p]));

    return teams
      .filter((team) => {
        const presence = presenceMap.get(team.id);
        const effectiveStatus = presence?.status ?? team.status;
        return (
          effectiveStatus === 'available' &&
          team.activeDuty &&
          team.activeAssignmentCount < team.maxWorkload
        );
      })
      .map((team) => {
        const cached = locMap.get(team.id);
        const presence = presenceMap.get(team.id);
        return {
          ...team,
          status: presence?.status ?? team.status,
          location: cached
            ? { latitude: cached.latitude, longitude: cached.longitude }
            : team.location,
          lastSeenAt: presence?.lastSeenAt ?? cached?.recordedAt ?? team.lastSeenAt,
        };
      });
  }

  async getNearbyTeams(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId: string;
  }): Promise<ResponderRecord[]> {
    return this.deps.geospatialRepo.findNearbyResponders({
      point: params.point,
      radiusMeters: params.radiusMeters,
      divisionId: params.divisionId,
      onlyAvailable: false,
      limit: 25,
    });
  }

  async getNearbyVillages(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
  }): Promise<VillageRecord[]> {
    return this.deps.geospatialRepo.findNearbyVillages({
      point: params.point,
      radiusMeters: params.radiusMeters,
      divisionId: params.divisionId,
      limit: 25,
    });
  }

  async getIncidentSpatialContext(incidentId: string): Promise<IncidentSpatialContext | null> {
    const incident = await this.deps.persistence.getIncidentById(incidentId);
    if (!incident) return null;

    const [nearbyVillages, nearbyResponders, activeObstructions, clusterResult] = await Promise.all([
      this.deps.geospatialRepo.findNearbyVillages({
        point: incident.location,
        radiusMeters: this.deps.env.GEO_DEFAULT_VILLAGE_RADIUS_METERS,
        divisionId: incident.divisionId,
        limit: 20,
      }),
      this.deps.geospatialRepo.findNearbyResponders({
        point: incident.location,
        radiusMeters: this.deps.env.GEO_DEFAULT_RESPONDER_RADIUS_METERS,
        divisionId: incident.divisionId,
        onlyAvailable: false,
        limit: 20,
      }),
      this.deps.geospatialRepo.findActiveObstructionsNear({
        divisionId: incident.divisionId,
        point: incident.location,
        radiusMeters: this.deps.env.GEO_DEFAULT_RESPONDER_RADIUS_METERS,
      }),
      this.deps.clusteringService
        ? this.deps.clusteringService.evaluateCluster({
            divisionId: incident.divisionId,
            point: incident.location,
            anchorIncident: incident,
            referenceTimeIso: incident.reportedAt,
          })
        : Promise.resolve(null),
    ]);

    return {
      incident,
      nearbyVillages,
      nearbyResponders,
      activeObstructions,
      ...(clusterResult ? { cluster: clusterResult.cluster } : {}),
    };
  }

  async recommendPatrolCandidates(params: {
    incidentId: string;
    requiredCapabilities?: string[];
  }): Promise<PatrolCandidateScore[]> {
    const incident = await this.deps.persistence.getIncidentById(params.incidentId);
    if (!incident) return [];

    const [teams, latestLocations, obstructions] = await Promise.all([
      this.deps.geospatialRepo.findDivisionTeams(incident.divisionId),
      this.deps.stateStore.listLatestLocationsForDivision(incident.divisionId),
      this.deps.geospatialRepo.findActiveObstructionsNear({
        divisionId: incident.divisionId,
        point: incident.location,
        radiusMeters: 50_000,
      }),
    ]);

    return this.deps.suitabilityEngine.rankCandidates({
      incident,
      teams,
      latestLocations,
      obstructions,
      requiredCapabilities: params.requiredCapabilities,
    });
  }
}
