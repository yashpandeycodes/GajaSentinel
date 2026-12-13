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
    let persistedToHistory = false;
    try {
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
      persistedToHistory = true;
    } catch {
      // Fallback below handles Member 2's Prisma ResponderLocation / ResponderProfile tables
    }

    // Sync into Member 2's Prisma ResponderLocation & ResponderProfile when UUID matches
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        input.responderId,
      )
    ) {
      try {
        await this.pg.query(
          `INSERT INTO "ResponderLocation" ("id", "responderId", "latitude", "longitude", "accuracy", "speed", "heading", "recordedAt")
           VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4, $5, $6, $7::timestamp)`,
          [
            input.responderId,
            input.latitude,
            input.longitude,
            input.accuracyMeters,
            input.speedMps ?? null,
            input.headingDeg ?? null,
            input.recordedAt,
          ],
        );
        await this.pg.query(
          `UPDATE "ResponderProfile"
           SET "currentLatitude" = $2, "currentLongitude" = $3, "lastLocationAt" = $4::timestamp, "updatedAt" = NOW()
           WHERE "id" = $1::uuid`,
          [input.responderId, input.latitude, input.longitude, input.recordedAt],
        );
        persistedToHistory = true;
      } catch {
        if (!persistedToHistory) throw new Error('Failed to persist location breadcrumb.');
      }
    }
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
    let updatedLegacy = false;
    try {
      const result = await this.pg.query(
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
      updatedLegacy = (result.rowCount ?? 0) > 0;
    } catch {
      // Fall back to Member 2's Prisma ResponderProfile table below
    }

    if (
      updatedLegacy ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        responderId,
      )
    ) {
      return;
    }

    const prismaStatusMap: Record<
      ResponderOperationalStatus,
      'AVAILABLE' | 'ASSIGNED' | 'EN_ROUTE' | 'ON_SITE' | 'UNAVAILABLE' | 'OFF_DUTY'
    > = {
      available: 'AVAILABLE',
      dispatched: 'EN_ROUTE',
      on_scene: 'ON_SITE',
      unavailable: 'UNAVAILABLE',
      offline: 'OFF_DUTY',
    };
    const mappedStatus = prismaStatusMap[status] ?? 'OFF_DUTY';

    await this.pg.query(
      `UPDATE "ResponderProfile"
       SET "status" = $2::"ResponderStatus", "updatedAt" = NOW()
       WHERE "id" = $1::uuid`,
      [responderId, mappedStatus],
    );
  }

  async getResponderById(responderId: string): Promise<ResponderRecord | null> {
    try {
      const result = await this.pg.query<ResponderRow>(
        `${RESPONDER_BASE_SELECT}
         WHERE r.id = $1
         LIMIT 1`,
        [responderId],
      );
      if (result.rows[0]) {
        return mapResponderRow(result.rows[0]);
      }
    } catch {
      // Fallback to Member 2's Prisma ResponderProfile table
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        responderId,
      )
    ) {
      return null;
    }

    const prismaRes = await this.pg.query<{
      id: string;
      userId: string;
      name: string;
      designation: string;
      division: string;
      status: string;
      currentLatitude: number | null;
      currentLongitude: number | null;
      lastLocationAt: Date | null;
    }>(
      `SELECT p."id"::text, p."userId"::text, u."name", p."designation", p."division", p."status"::text, p."currentLatitude", p."currentLongitude", p."lastLocationAt"
       FROM "ResponderProfile" p
       INNER JOIN "User" u ON u."id" = p."userId"
       WHERE p."id" = $1::uuid
       LIMIT 1`,
      [responderId],
    );

    const row = prismaRes.rows[0];
    if (!row) return null;

    const statusMap: Record<string, ResponderOperationalStatus> = {
      AVAILABLE: 'available',
      ASSIGNED: 'dispatched',
      EN_ROUTE: 'dispatched',
      ON_SITE: 'on_scene',
      UNAVAILABLE: 'unavailable',
      OFF_DUTY: 'offline',
    };

    return {
      id: row.id,
      userId: row.userId,
      teamName: row.name || row.designation,
      divisionId: row.division || 'Odisha Forest Division',
      status: statusMap[row.status] ?? 'available',
      trackingConsent: true,
      activeDuty: row.status !== 'OFF_DUTY',
      capabilities: [row.designation],
      activeAssignmentCount: 0,
      maxWorkload: 2,
      ...(row.currentLatitude !== null && row.currentLongitude !== null
        ? { location: { latitude: row.currentLatitude, longitude: row.currentLongitude } }
        : {}),
      ...(row.lastLocationAt ? { lastSeenAt: row.lastLocationAt.toISOString() } : {}),
    };
  }

  async getResponderByUserId(userId: string): Promise<ResponderRecord | null> {
    try {
      const result = await this.pg.query<ResponderRow>(
        `${RESPONDER_BASE_SELECT}
         WHERE r.user_id = $1
         LIMIT 1`,
        [userId],
      );
      if (result.rows[0]) {
        return mapResponderRow(result.rows[0]);
      }
    } catch {
      // Fallback to Member 2's Prisma ResponderProfile table
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        userId,
      )
    ) {
      return null;
    }

    const prismaRes = await this.pg.query<{ id: string }>(
      `SELECT "id"::text FROM "ResponderProfile" WHERE "userId" = $1::uuid LIMIT 1`,
      [userId],
    );
    return prismaRes.rows[0] ? this.getResponderById(prismaRes.rows[0].id) : null;
  }

  async getIncidentById(incidentId: string): Promise<IncidentRecord | null> {
    try {
      const result = await this.pg.query<IncidentRow>(
        `${INCIDENT_BASE_SELECT}
         WHERE i.id = $1
         LIMIT 1`,
        [incidentId],
      );
      if (result.rows[0]) {
        return mapIncidentRow(result.rows[0]);
      }
    } catch {
      // Fallback to Member 2's Prisma Incident table
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        incidentId,
      )
    ) {
      return null;
    }

    const prismaInc = await this.pg.query<{
      id: string;
      status: string;
      riskLevel: string;
      latitude: number;
      longitude: number;
      createdAt: Date;
      verifiedAt: Date | null;
    }>(
      `SELECT "id"::text, "status"::text, "riskLevel"::text, "latitude", "longitude", "createdAt", "verifiedAt"
       FROM "Incident"
       WHERE "id" = $1::uuid
       LIMIT 1`,
      [incidentId],
    );
    const inc = prismaInc.rows[0];
    if (!inc) return null;

    return {
      id: inc.id,
      divisionId: 'Odisha Forest Division',
      status:
        inc.status === 'RESOLVED' || inc.status === 'CLOSED'
          ? 'resolved'
          : inc.status === 'RESPONDING'
            ? 'in_progress'
            : inc.status === 'RESPONSE_PLANNED'
              ? 'assigned'
              : inc.status === 'VERIFIED'
                ? 'verified'
                : 'reported',
      verificationStatus: inc.verifiedAt ? 'verified' : 'pending_review',
      severity:
        inc.riskLevel === 'CRITICAL'
          ? 'critical'
          : inc.riskLevel === 'HIGH'
            ? 'high'
            : inc.riskLevel === 'LOW'
              ? 'low'
              : 'medium',
      location: { latitude: inc.latitude, longitude: inc.longitude },
      reportedAt: inc.createdAt.toISOString(),
      ...(inc.verifiedAt ? { verifiedAt: inc.verifiedAt.toISOString() } : {}),
    };
  }
}
