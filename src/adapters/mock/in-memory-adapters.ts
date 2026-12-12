import crypto from 'node:crypto';
import { fuzzGeoPoint, haversineDistanceMeters, pointInPolygonRing } from '../../contracts/geo-math';
import type { ResponderOperationalStatus } from '../../contracts/events.contract';
import type {
  DomainEventAuditInput,
  GeoPoint,
  GeofenceEvaluationHit,
  GeofenceEventInput,
  GeofenceRecord,
  GeospatialRepositoryPort,
  IncidentRecord,
  LocationBreadcrumbInput,
  PersistencePort,
  ResponderRecord,
  RoadObstructionRecord,
  VillageRecord,
} from '../../contracts/persistence.contract';

export class InMemoryPersistenceAndGeoAdapter implements PersistencePort, GeospatialRepositoryPort {
  public readonly divisions = new Map<string, { id: string; name: string }>();
  public readonly villages = new Map<string, VillageRecord>();
  public readonly responders = new Map<string, ResponderRecord>();
  public readonly incidents = new Map<string, IncidentRecord>();
  public readonly geofences = new Map<string, GeofenceRecord>();
  public readonly obstructions = new Map<string, RoadObstructionRecord>();
  public readonly locationHistory: LocationBreadcrumbInput[] = [];
  public readonly geofenceEvents: GeofenceEventInput[] = [];
  public readonly domainEventAudits: DomainEventAuditInput[] = [];

  private readonly seenBreadcrumbIds = new Set<string>();
  private readonly seenGeofenceEventIds = new Set<string>();
  private readonly seenDomainEventIds = new Set<string>();

  async saveLocationBreadcrumb(input: LocationBreadcrumbInput): Promise<void> {
    if (this.seenBreadcrumbIds.has(input.eventId)) return;
    this.seenBreadcrumbIds.add(input.eventId);
    this.locationHistory.push({ ...input });

    const responder = this.responders.get(input.responderId);
    if (responder) {
      responder.location = { latitude: input.latitude, longitude: input.longitude };
      responder.lastSeenAt = input.recordedAt;
    }
  }

  async saveGeofenceEvent(input: GeofenceEventInput): Promise<void> {
    if (this.seenGeofenceEventIds.has(input.eventId)) return;
    this.seenGeofenceEventIds.add(input.eventId);
    this.geofenceEvents.push({ ...input });
  }

  async saveRoadObstruction(
    input: Omit<RoadObstructionRecord, 'reportedAt' | 'isActive'> & { reportedAt: string },
  ): Promise<RoadObstructionRecord> {
    const record: RoadObstructionRecord = {
      ...input,
      id: input.id || `obs-${crypto.randomUUID()}`,
      isActive: true,
    };
    this.obstructions.set(record.id, record);
    return record;
  }

  async saveDomainEventAudit(input: DomainEventAuditInput): Promise<void> {
    if (this.seenDomainEventIds.has(input.eventId)) return;
    this.seenDomainEventIds.add(input.eventId);
    this.domainEventAudits.push({ ...input });
  }

  async updateResponderStatus(
    responderId: string,
    status: ResponderOperationalStatus,
    options?: { activeDuty?: boolean; trackingConsent?: boolean },
  ): Promise<void> {
    const responder = this.responders.get(responderId);
    if (!responder) return;
    responder.status = status;
    if (options?.activeDuty !== undefined) responder.activeDuty = options.activeDuty;
    if (options?.trackingConsent !== undefined) responder.trackingConsent = options.trackingConsent;
  }

  async getResponderById(responderId: string): Promise<ResponderRecord | null> {
    const r = this.responders.get(responderId);
    return r ? { ...r, capabilities: [...r.capabilities] } : null;
  }

  async getResponderByUserId(userId: string): Promise<ResponderRecord | null> {
    for (const r of this.responders.values()) {
      if (r.userId === userId) return { ...r, capabilities: [...r.capabilities] };
    }
    return null;
  }

  async getIncidentById(incidentId: string): Promise<IncidentRecord | null> {
    const inc = this.incidents.get(incidentId);
    return inc ? { ...inc } : null;
  }

  async calculateDistanceMeters(a: GeoPoint, b: GeoPoint): Promise<number> {
    return haversineDistanceMeters(a, b);
  }

  async findNearbyVillages(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    limit?: number;
  }): Promise<VillageRecord[]> {
    const results: VillageRecord[] = [];
    for (const v of this.villages.values()) {
      if (params.divisionId && v.divisionId !== params.divisionId) continue;
      const distanceMeters = haversineDistanceMeters(params.point, v.center);
      if (distanceMeters <= params.radiusMeters) {
        results.push({ ...v, distanceMeters });
      }
    }
    results.sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
    return params.limit ? results.slice(0, params.limit) : results;
  }

  async findNearbyResponders(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    onlyAvailable?: boolean;
    limit?: number;
  }): Promise<ResponderRecord[]> {
    const results: ResponderRecord[] = [];
    for (const r of this.responders.values()) {
      if (params.divisionId && r.divisionId !== params.divisionId) continue;
      if (params.onlyAvailable && r.status !== 'available') continue;
      if (!r.location) continue;
      const distanceMeters = haversineDistanceMeters(params.point, r.location);
      if (distanceMeters <= params.radiusMeters) {
        results.push({ ...r, capabilities: [...r.capabilities], distanceMeters });
      }
    }
    results.sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
    return params.limit ? results.slice(0, params.limit) : results;
  }

  async findIncidentsInRadius(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    statuses?: IncidentRecord['status'][];
    sinceIso?: string;
  }): Promise<IncidentRecord[]> {
    const sinceMs = params.sinceIso ? Date.parse(params.sinceIso) : null;
    const results: IncidentRecord[] = [];
    for (const inc of this.incidents.values()) {
      if (params.divisionId && inc.divisionId !== params.divisionId) continue;
      if (params.statuses && !params.statuses.includes(inc.status)) continue;
      if (sinceMs !== null && Date.parse(inc.reportedAt) < sinceMs) continue;
      const dist = haversineDistanceMeters(params.point, inc.location);
      if (dist <= params.radiusMeters) {
        results.push({ ...inc });
      }
    }
    return results;
  }

  async isPointInPolygon(point: GeoPoint, polygonRing: Array<[number, number]>): Promise<boolean> {
    return pointInPolygonRing(point, polygonRing);
  }

  async evaluateActiveGeofences(params: {
    point: GeoPoint;
    divisionId: string;
  }): Promise<GeofenceEvaluationHit[]> {
    const hits: GeofenceEvaluationHit[] = [];
    for (const fence of this.geofences.values()) {
      if (!fence.isActive || fence.divisionId !== params.divisionId) continue;
      if (fence.fenceKind === 'circle' && fence.center && fence.radiusMeters) {
        const distanceMeters = haversineDistanceMeters(params.point, fence.center);
        hits.push({
          geofence: fence,
          isInside: distanceMeters <= fence.radiusMeters,
          distanceMeters,
        });
      } else if (fence.fenceKind === 'polygon' && fence.polygonRing) {
        const isInside = pointInPolygonRing(params.point, fence.polygonRing);
        const centroid = fence.center ?? {
          latitude: fence.polygonRing[0]?.[1] ?? params.point.latitude,
          longitude: fence.polygonRing[0]?.[0] ?? params.point.longitude,
        };
        hits.push({
          geofence: fence,
          isInside,
          distanceMeters: isInside ? 0 : haversineDistanceMeters(params.point, centroid),
        });
      }
    }
    return hits;
  }

  async upsertGeofence(geofence: GeofenceRecord): Promise<GeofenceRecord> {
    const copy = { ...geofence };
    this.geofences.set(copy.id, copy);
    return copy;
  }

  async setGeofenceActive(geofenceId: string, isActive: boolean): Promise<void> {
    const fence = this.geofences.get(geofenceId);
    if (fence) fence.isActive = isActive;
  }

  async findActiveObstructionsNear(params: {
    divisionId: string;
    point: GeoPoint;
    radiusMeters: number;
  }): Promise<RoadObstructionRecord[]> {
    const results: RoadObstructionRecord[] = [];
    for (const obs of this.obstructions.values()) {
      if (!obs.isActive || obs.divisionId !== params.divisionId) continue;
      if (haversineDistanceMeters(params.point, obs.location) <= params.radiusMeters) {
        results.push({ ...obs });
      }
    }
    return results;
  }

  async findDivisionTeams(divisionId: string): Promise<ResponderRecord[]> {
    const results: ResponderRecord[] = [];
    for (const r of this.responders.values()) {
      if (r.divisionId === divisionId) {
        results.push({ ...r, capabilities: [...r.capabilities] });
      }
    }
    return results;
  }

  async findMapSnapshot(divisionId: string, includeSensitiveLocations: boolean): Promise<{
    incidents: IncidentRecord[];
    responders: ResponderRecord[];
    geofences: GeofenceRecord[];
    obstructions: RoadObstructionRecord[];
  }> {
    const incidents = Array.from(this.incidents.values())
      .filter((i) => i.divisionId === divisionId)
      .map((inc) => {
        if (includeSensitiveLocations) return { ...inc };
        const publicLoc = inc.publicLocation ?? fuzzGeoPoint(inc.location, 750, inc.id);
        return { ...inc, location: publicLoc, publicLocation: publicLoc };
      });

    // Citizens NEVER receive private responder GPS coordinates
    const responders = includeSensitiveLocations
      ? Array.from(this.responders.values())
          .filter((r) => r.divisionId === divisionId)
          .map((r) => ({ ...r }))
      : [];

    const geofences = Array.from(this.geofences.values()).filter(
      (g) => g.divisionId === divisionId && g.isActive,
    );

    const obstructions = Array.from(this.obstructions.values()).filter(
      (o) => o.divisionId === divisionId && o.isActive,
    );

    return { incidents, responders, geofences, obstructions };
  }
}


