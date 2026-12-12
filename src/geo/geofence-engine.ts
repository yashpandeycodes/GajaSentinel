import crypto from 'node:crypto';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../config/logger';
import type { GeofenceTransitionPayload } from '../contracts/events.contract';
import { haversineDistanceMeters, pointInPolygonRing } from '../contracts/geo-math';
import type {
  GeoPoint,
  GeofenceRecord,
  GeospatialRepositoryPort,
  PersistencePort,
} from '../contracts/persistence.contract';
import type { OperationalStateStore } from '../contracts/redis.contract';

export interface GeofenceEngineOptions {
  /** Optional TTL in seconds for geofence membership deduplication state in Redis. */
  membershipTtlSeconds?: number;
  log?: Logger;
}

export interface EvaluateGeofencePositionParams {
  entityType: 'responder' | 'incident';
  entityId: string;
  divisionId: string;
  point: GeoPoint;
  occurredAt?: string;
}

/**
 * Evaluates responder/incident positions against active circular and polygon geofences,
 * deduplicates enter/exit transitions via OperationalStateStore, and persists audit events.
 *
 * IMPORTANT: All emitted GeofenceTransitionPayload records set `advisoryOnly: true`.
 * Geofence transitions are operational signals for officer review, never automatic emergencies.
 */
export class GeofenceEngine {
  private readonly membershipTtlSeconds?: number;
  private readonly log: Logger;

  constructor(
    private readonly geoRepo: GeospatialRepositoryPort,
    private readonly persistence: PersistencePort,
    private readonly stateStore: OperationalStateStore,
    options: GeofenceEngineOptions = {},
  ) {
    this.membershipTtlSeconds = options.membershipTtlSeconds;
    this.log = (options.log ?? defaultLogger).child({ component: 'geofence-engine' });
  }

  async upsertGeofence(geofence: GeofenceRecord): Promise<GeofenceRecord> {
    if (geofence.fenceKind === 'circle') {
      if (!geofence.center || !geofence.radiusMeters || geofence.radiusMeters <= 0) {
        throw new Error('Circular geofence requires a valid center and positive radiusMeters.');
      }
      return this.geoRepo.upsertGeofence(geofence);
    }

    if (!geofence.polygonRing || geofence.polygonRing.length < 3) {
      throw new Error('Polygon geofence requires a polygonRing with at least 3 vertices.');
    }

    const first = geofence.polygonRing[0];
    const last = geofence.polygonRing[geofence.polygonRing.length - 1];
    const closedRing =
      first[0] === last[0] && first[1] === last[1]
        ? geofence.polygonRing
        : [...geofence.polygonRing, [first[0], first[1]] as [number, number]];

    return this.geoRepo.upsertGeofence({
      ...geofence,
      polygonRing: closedRing,
    });
  }

  async activateGeofence(geofenceId: string): Promise<void> {
    await this.geoRepo.setGeofenceActive(geofenceId, true);
  }

  async deactivateGeofence(geofenceId: string): Promise<void> {
    await this.geoRepo.setGeofenceActive(geofenceId, false);
  }

  /**
   * Direct geometry check for a single geofence (supports circle and polygon).
   */
  async isPointInsideGeofence(point: GeoPoint, geofence: GeofenceRecord): Promise<boolean> {
    if (!geofence.isActive) return false;

    if (geofence.fenceKind === 'circle') {
      if (!geofence.center || !geofence.radiusMeters || geofence.radiusMeters <= 0) {
        return false;
      }
      return haversineDistanceMeters(point, geofence.center) <= geofence.radiusMeters;
    }

    if (geofence.fenceKind === 'polygon' && geofence.polygonRing && geofence.polygonRing.length >= 3) {
      try {
        return await this.geoRepo.isPointInPolygon(point, geofence.polygonRing);
      } catch {
        return pointInPolygonRing(point, geofence.polygonRing);
      }
    }

    return false;
  }

  /**
   * Evaluates a coordinate against all active division geofences, prevents duplicate
   * enter/exit transitions using OperationalStateStore, persists transitions via
   * PersistencePort, and returns advisory-only payloads.
   */
  async evaluatePosition(
    params: EvaluateGeofencePositionParams,
  ): Promise<GeofenceTransitionPayload[]> {
    const occurredAt = params.occurredAt ?? new Date().toISOString();
    const entityKey = `${params.entityType}:${params.entityId}`;
    const hits = await this.geoRepo.evaluateActiveGeofences({
      point: params.point,
      divisionId: params.divisionId,
    });

    const transitions: GeofenceTransitionPayload[] = [];

    for (const hit of hits) {
      const prevInside = await this.stateStore.getGeofenceMembership(entityKey, hit.geofence.id);

      let transition: 'enter' | 'exit' | null = null;
      if (hit.isInside && prevInside !== true) {
        transition = 'enter';
      } else if (!hit.isInside && prevInside === true) {
        transition = 'exit';
      }

      if (!transition) {
        if (prevInside === null && !hit.isInside) {
          await this.stateStore.setGeofenceMembership(
            entityKey,
            hit.geofence.id,
            false,
            this.membershipTtlSeconds,
          );
        }
        continue;
      }

      const eventId = `gf-${crypto.randomUUID()}`;

      await this.persistence.saveGeofenceEvent({
        eventId,
        geofenceId: hit.geofence.id,
        entityType: params.entityType,
        entityId: params.entityId,
        transition,
        latitude: params.point.latitude,
        longitude: params.point.longitude,
        occurredAt,
      });

      await this.stateStore.setGeofenceMembership(
        entityKey,
        hit.geofence.id,
        hit.isInside,
        this.membershipTtlSeconds,
      );

      this.log.info(
        {
          event: 'geofence.transition.detected',
          eventId,
          geofenceId: hit.geofence.id,
          zoneType: hit.geofence.zoneType,
          entityType: params.entityType,
          entityId: params.entityId,
          transition,
        },
        'Advisory geofence transition recorded',
      );

      transitions.push({
        eventId,
        timestamp: occurredAt,
        geofenceId: hit.geofence.id,
        geofenceName: hit.geofence.name,
        zoneType: hit.geofence.zoneType,
        divisionId: hit.geofence.divisionId,
        entityType: params.entityType,
        entityId: params.entityId,
        transition,
        latitude: params.point.latitude,
        longitude: params.point.longitude,
        advisoryOnly: true,
      });
    }

    return transitions;
  }
}
