import crypto from 'node:crypto';
import type { ResponderOperationalStatus } from '../../contracts/events.contract';
import type {
  DomainEventAuditInput,
  GeofenceEventInput,
  IncidentRecord,
  LocationBreadcrumbInput,
  PersistencePort,
  ResponderRecord,
  RoadObstructionRecord,
} from '../../contracts/persistence.contract';
import type { PgClientManager } from './pg-client';
import {
  INCIDENT_BASE_SELECT,
  RESPONDER_BASE_SELECT,
  type IncidentRow,
  type ResponderRow,
  type RoadObstructionRow,
  mapIncidentRow,
  mapObstructionRow,
  mapResponderRow,
} from './row-mappers';

/**
 * PostgreSQL / PostGIS persistence adapter implementing PersistencePort.
 * All writes use parameterized SQL and idempotent conflict guards where appropriate.
 */
export class PgPersistenceAdapter implements PersistencePort {
  constructor(private readonly pg: PgClientManager) {}

  async saveLocationBreadcrumb(input: LocationBreadcrumbInput): Promise<void> {
    await this.pg.query(
      `INSERT INTO responder_location_history (
         event_id,
         responder_id,
         assignment_id,
         location,
         accuracy_meters,
         speed_mps,
         heading_deg,
         recorded_at
       )
       VALUES (
         $1,
         $2,
         $3,
         ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography,
         $6,
         $7,
         $8,
         $9::timestamptz
       )
       ON CONFLICT (event_id) DO NOTHING`,
      [
        input.eventId,
        input.responderId,
        input.assignmentId ?? null,
        input.longitude,
        input.latitude,
        input.accuracyMeters,
        input.speedMps ?? null,
        input.headingDeg ?? null,
        input.recordedAt,
      ],
    );
  }

  async saveGeofenceEvent(input: GeofenceEventInput): Promise<void> {
    await this.pg.query(
      `INSERT INTO geofence_events (
         event_id,
         geofence_id,
         entity_type,
         entity_id,
         transition,
         location,
         occurred_at
       )
       VALUES (
         $1,
         $2,
         $3,
         $4,
         $5,
         ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography,
         $8::timestamptz
       )
       ON CONFLICT (event_id) DO NOTHING`,
      [
        input.eventId,
        input.geofenceId,
        input.entityType,
        input.entityId,
        input.transition,
        input.longitude,
        input.latitude,
        input.occurredAt,
      ],
    );
  }

  async saveRoadObstruction(
    input: Omit<RoadObstructionRecord, 'reportedAt' | 'isActive'> & { reportedAt: string },
  ): Promise<RoadObstructionRecord> {
    const id = input.id || `obs-${crypto.randomUUID()}`;

    const result = await this.pg.query<RoadObstructionRow>(
      `INSERT INTO road_obstructions (
         id,
         division_id,
         incident_id,
         reported_by_user_id,
         description,
         severity,
         location,
         radius_meters,
         is_active,
         reported_at
       )
       VALUES (
         $1,
         $2,
         $3,
         $4,
         $5,
         $6,
         ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography,
         $9,
         TRUE,
         $10::timestamptz
       )
       RETURNING
         id,
         division_id,
         incident_id,
         reported_by_user_id,
         description,
         severity,
         ST_Y(location::geometry) AS latitude,
         ST_X(location::geometry) AS longitude,
         radius_meters,
         is_active,
         reported_at`,
      [
        id,
        input.divisionId,
        input.incidentId ?? null,
        input.reportedByUserId,
        input.description,
        input.severity,
        input.location.longitude,
        input.location.latitude,
        input.radiusMeters,
        input.reportedAt,
      ],
    );

    return mapObstructionRow(result.rows[0]);
  }

  async saveDomainEventAudit(input: DomainEventAuditInput): Promise<void> {
    await this.pg.query(
      `INSERT INTO realtime_domain_events (
         event_id,
         event_name,
         room,
         actor_user_id,
         payload,
         occurred_at
       )
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::timestamptz)
       ON CONFLICT (event_id) DO NOTHING`,
      [
        input.eventId,
        input.eventName,
        input.room,
        input.actorUserId ?? null,
        JSON.stringify(input.payload),
        input.occurredAt,
      ],
    );
  }

  async updateResponderStatus(
    responderId: string,
    status: ResponderOperationalStatus,
    options?: { activeDuty?: boolean; trackingConsent?: boolean },
  ): Promise<void> {
    await this.pg.query(
      `UPDATE responders
       SET
         status = $2,
         active_duty = COALESCE($3, active_duty),
         tracking_consent = COALESCE($4, tracking_consent),
         updated_at = NOW()
       WHERE id = $1`,
      [
        responderId,
        status,
        options?.activeDuty ?? null,
        options?.trackingConsent ?? null,
      ],
    );
  }

  async getResponderById(responderId: string): Promise<ResponderRecord | null> {
    const result = await this.pg.query<ResponderRow>(
      `${RESPONDER_BASE_SELECT}
       WHERE r.id = $1
       LIMIT 1`,
      [responderId],
    );

    return result.rows[0] ? mapResponderRow(result.rows[0]) : null;
  }

  async getResponderByUserId(userId: string): Promise<ResponderRecord | null> {
    const result = await this.pg.query<ResponderRow>(
      `${RESPONDER_BASE_SELECT}
       WHERE r.user_id = $1
       LIMIT 1`,
      [userId],
    );

    return result.rows[0] ? mapResponderRow(result.rows[0]) : null;
  }

  async getIncidentById(incidentId: string): Promise<IncidentRecord | null> {
    const result = await this.pg.query<IncidentRow>(
      `${INCIDENT_BASE_SELECT}
       WHERE i.id = $1
       LIMIT 1`,
      [incidentId],
    );

    return result.rows[0] ? mapIncidentRow(result.rows[0]) : null;
  }
}
