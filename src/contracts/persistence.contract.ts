import type { ResponderOperationalStatus } from './events.contract';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface VillageRecord {
  id: string;
  name: string;
  divisionId: string;
  population: number;
  center: GeoPoint;
  distanceMeters?: number;
}

export interface ResponderRecord {
  id: string;
  userId: string;
  teamName: string;
  divisionId: string;
  status: ResponderOperationalStatus;
  trackingConsent: boolean;
  activeDuty: boolean;
  capabilities: string[];
  activeAssignmentCount: number;
  maxWorkload: number;
  location?: GeoPoint;
  distanceMeters?: number;
  lastSeenAt?: string;
}

export interface IncidentRecord {
  id: string;
  divisionId: string;
  status: 'reported' | 'verified' | 'assigned' | 'in_progress' | 'resolved' | 'false_alarm';
  verificationStatus: 'unverified' | 'pending_review' | 'verified' | 'rejected';
  severity: 'low' | 'medium' | 'high' | 'critical';
  location: GeoPoint;
  publicLocation?: GeoPoint;
  clusterId?: string;
  reportedAt: string;
  verifiedAt?: string;
}

export interface GeofenceRecord {
  id: string;
  name: string;
  divisionId: string;
  zoneType: 'village_buffer' | 'elephant_corridor' | 'incident_perimeter' | 'restricted_forest' | 'alert_zone';
  fenceKind: 'circle' | 'polygon';
  center?: GeoPoint;
  radiusMeters?: number;
  /** GeoJSON-style closed ring of [longitude, latitude] coordinates */
  polygonRing?: Array<[number, number]>;
  isActive: boolean;
  metadata?: Record<string, unknown>;
}

export interface GeofenceEvaluationHit {
  geofence: GeofenceRecord;
  isInside: boolean;
  distanceMeters: number;
}

export interface RoadObstructionRecord {
  id: string;
  divisionId: string;
  incidentId?: string;
  reportedByUserId: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'blocking';
  location: GeoPoint;
  radiusMeters: number;
  isActive: boolean;
  reportedAt: string;
}

export interface IncidentClusterRecord {
  id: string;
  divisionId: string;
  centroid: GeoPoint;
  radiusMeters: number;
  incidentCount: number;
  verifiedCount: number;
  status: 'advisory' | 'corroborated' | 'resolved';
  windowStart: string;
  windowEnd: string;
  incidentIds: string[];
}

export interface LocationBreadcrumbInput {
  eventId: string;
  responderId: string;
  assignmentId?: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  speedMps?: number;
  headingDeg?: number;
  recordedAt: string;
}

export interface GeofenceEventInput {
  eventId: string;
  geofenceId: string;
  entityType: 'responder' | 'incident';
  entityId: string;
  transition: 'enter' | 'exit';
  latitude: number;
  longitude: number;
  occurredAt: string;
}

export interface DomainEventAuditInput {
  eventId: string;
  eventName: string;
  room: string;
  actorUserId?: string;
  payload: Record<string, unknown>;
  occurredAt: string;
}

/**
 * Persistence contract for Member 2's PostgreSQL database.
 */
export interface PersistencePort {
  saveLocationBreadcrumb(input: LocationBreadcrumbInput): Promise<void>;
  saveGeofenceEvent(input: GeofenceEventInput): Promise<void>;
  saveRoadObstruction(input: Omit<RoadObstructionRecord, 'reportedAt' | 'isActive'> & { reportedAt: string }): Promise<RoadObstructionRecord>;
  saveDomainEventAudit(input: DomainEventAuditInput): Promise<void>;
  updateResponderStatus(
    responderId: string,
    status: ResponderOperationalStatus,
    options?: { activeDuty?: boolean; trackingConsent?: boolean },
  ): Promise<void>;
  getResponderById(responderId: string): Promise<ResponderRecord | null>;
  getResponderByUserId(userId: string): Promise<ResponderRecord | null>;
  getIncidentById(incidentId: string): Promise<IncidentRecord | null>;
}

/**
 * PostGIS spatial query contract.
 */
export interface GeospatialRepositoryPort {
  calculateDistanceMeters(a: GeoPoint, b: GeoPoint): Promise<number>;
  findNearbyVillages(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    limit?: number;
  }): Promise<VillageRecord[]>;
  findNearbyResponders(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    onlyAvailable?: boolean;
    limit?: number;
  }): Promise<ResponderRecord[]>;
  findIncidentsInRadius(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    statuses?: IncidentRecord['status'][];
    sinceIso?: string;
  }): Promise<IncidentRecord[]>;
  isPointInPolygon(point: GeoPoint, polygonRing: Array<[number, number]>): Promise<boolean>;
  evaluateActiveGeofences(params: {
    point: GeoPoint;
    divisionId: string;
  }): Promise<GeofenceEvaluationHit[]>;
  upsertGeofence(geofence: GeofenceRecord): Promise<GeofenceRecord>;
  setGeofenceActive(geofenceId: string, isActive: boolean): Promise<void>;
  findActiveObstructionsNear(params: {
    divisionId: string;
    point: GeoPoint;
    radiusMeters: number;
  }): Promise<RoadObstructionRecord[]>;
  findDivisionTeams(divisionId: string): Promise<ResponderRecord[]>;
  findMapSnapshot(divisionId: string, includeSensitiveLocations: boolean): Promise<{
    incidents: IncidentRecord[];
    responders: ResponderRecord[];
    geofences: GeofenceRecord[];
    obstructions: RoadObstructionRecord[];
  }>;
}
