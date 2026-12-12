import type {
  GeoPoint,
  IncidentClusterRecord,
  IncidentRecord,
  ResponderRecord,
  RoadObstructionRecord,
  VillageRecord,
} from './persistence.contract';

export interface PatrolCandidateScore {
  responderId: string;
  teamName: string;
  divisionId: string;
  status: ResponderRecord['status'];
  eligible: boolean;
  disqualificationReason?: string;
  suitabilityScore: number; // 0..100
  distanceMeters: number;
  estimatedTravelMinutes: number;
  isStraightLineApprox: boolean;
  distanceLabel: string;
  routeFeasible: boolean;
  obstructedByIds: string[];
  activeAssignmentCount: number;
  maxWorkload: number;
  reasons: string[];
}

export interface IncidentSpatialContext {
  incident: IncidentRecord;
  nearbyVillages: VillageRecord[];
  nearbyResponders: ResponderRecord[];
  activeObstructions: RoadObstructionRecord[];
  cluster?: IncidentClusterRecord;
}

/**
 * Contract exposed to Member 4 (Gemini AI & AI Commander).
 * Read/recommendation only — AI cannot directly mutate assignments or DB state.
 */
export interface AiCommanderSpatialContract {
  getAvailableResponders(divisionId: string): Promise<ResponderRecord[]>;
  getNearbyTeams(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId: string;
  }): Promise<ResponderRecord[]>;
  getNearbyVillages(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
  }): Promise<VillageRecord[]>;
  getIncidentSpatialContext(incidentId: string): Promise<IncidentSpatialContext | null>;
  recommendPatrolCandidates(params: {
    incidentId: string;
    requiredCapabilities?: string[];
  }): Promise<PatrolCandidateScore[]>;
}
