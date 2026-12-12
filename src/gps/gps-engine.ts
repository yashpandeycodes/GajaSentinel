import type { Logger } from 'pino';
import { z } from 'zod';
import type { AppEnv } from '../config/env';
import { logger as defaultLogger } from '../config/logger';
import type { AuthenticatedUser } from '../contracts/auth.contract';
import {
  type AckFailure,
  type AckResponse,
  type ResponderLocationBroadcastPayload,
  type ResponderLocationUpdateInput,
  responderLocationUpdateSchema,
  roomName,
} from '../contracts/events.contract';
import { haversineDistanceMeters } from '../contracts/geo-math';
import type { PersistencePort, ResponderRecord } from '../contracts/persistence.contract';
import type { CachedResponderLocation, OperationalStateStore } from '../contracts/redis.contract';

export interface GpsProcessResult {
  responderId: string;
  divisionId: string;
  recordedAt: string;
  persisted: boolean;
  broadcasted: boolean;
  geofenceChecked: boolean;
  broadcastRooms: string[];
}

export interface StaleLocationInfo {
  responderId: string;
  lastSeenAt: string;
  ageSeconds: number;
}

export interface GpsTrackingEngineDeps {
  env: AppEnv;
  persistence: PersistencePort;
  stateStore: OperationalStateStore;
  logger?: Logger;
  now?: () => Date;
  resolveIncidentId?: (params: {
    responderId: string;
    assignmentId?: string;
  }) => Promise<string | null | undefined>;
  onLocationBroadcast?: (params: {
    rooms: string[];
    payload: ResponderLocationBroadcastPayload;
  }) => Promise<void> | void;
  onGeofenceCheck?: (params: {
    responder: ResponderRecord;
    location: CachedResponderLocation;
  }) => Promise<void> | void;
}

export interface StaleSweepOptions {
  divisionIds: string[] | (() => Promise<string[]> | string[]);
  intervalMs?: number;
  onStaleDetected?: (divisionId: string, stale: StaleLocationInfo[]) => Promise<void> | void;
}

const gpsPayloadSchema = responderLocationUpdateSchema.omit({ accuracyMeters: true }).extend({
  accuracyMeters: z.number().finite().positive(),
});

export class GpsTrackingEngine {
  private readonly env: AppEnv;
  private readonly persistence: PersistencePort;
  private readonly stateStore: OperationalStateStore;
  private readonly logger: Logger;
  private readonly now: () => Date;
  private readonly resolveIncidentId?: GpsTrackingEngineDeps['resolveIncidentId'];
  private readonly onLocationBroadcast?: GpsTrackingEngineDeps['onLocationBroadcast'];
  private readonly onGeofenceCheck?: GpsTrackingEngineDeps['onGeofenceCheck'];

  private staleSweepTimer: ReturnType<typeof setInterval> | null = null;
  private staleSweepRunning = false;

  constructor(deps: GpsTrackingEngineDeps) {
    this.env = deps.env;
    this.persistence = deps.persistence;
    this.stateStore = deps.stateStore;
    this.logger = deps.logger ?? defaultLogger;
    this.now = deps.now ?? (() => new Date());
    this.resolveIncidentId = deps.resolveIncidentId;
    this.onLocationBroadcast = deps.onLocationBroadcast;
    this.onGeofenceCheck = deps.onGeofenceCheck;
  }

  private failure(
    errorCode: AckFailure['errorCode'],
    message: string,
    eventId?: string,
    retryable?: boolean,
  ): AckFailure {
    return {
      ok: false,
      eventId,
      serverTimestamp: this.now().toISOString(),
      errorCode,
      message,
      ...(retryable !== undefined ? { retryable } : {}),
    };
  }

  private async resolveAuthorizedResponder(
    user: AuthenticatedUser,
    requestedResponderId?: string,
  ): Promise<{ responder?: ResponderRecord; error?: AckFailure }> {
    if (user.role !== 'responder' && user.role !== 'admin') {
      return {
        error: this.failure(
          'FORBIDDEN',
          'Only authenticated responders or admins may submit GPS location updates.',
        ),
      };
    }

    if (user.role === 'responder') {
      if (requestedResponderId && user.responderId && requestedResponderId !== user.responderId) {
        return {
          error: this.failure(
            'FORBIDDEN',
            'Responder impersonation is forbidden: responderId does not match session identity.',
          ),
        };
      }

      const responder = user.responderId
        ? await this.persistence.getResponderById(user.responderId)
        : await this.persistence.getResponderByUserId(user.userId);

      if (!responder) {
        return {
          error: this.failure('FORBIDDEN', 'No registered responder record found for authenticated user.'),
        };
      }

      if (responder.userId !== user.userId) {
        return {
          error: this.failure(
            'FORBIDDEN',
            'Responder record ownership mismatch with authenticated user.',
          ),
        };
      }

      if (requestedResponderId && requestedResponderId !== responder.id) {
        return {
          error: this.failure(
            'FORBIDDEN',
            'Responder impersonation is forbidden: cannot update another responder location.',
          ),
        };
      }

      if (responder.divisionId !== user.divisionId) {
        return {
          error: this.failure(
            'FORBIDDEN',
            'Responder division mismatch with authenticated session.',
          ),
        };
      }

      return { responder };
    }

    // Admin path
    const targetId = requestedResponderId ?? user.responderId;
    const responder = targetId
      ? await this.persistence.getResponderById(targetId)
      : await this.persistence.getResponderByUserId(user.userId);

    if (!responder) {
      return {
        error: this.failure('FORBIDDEN', 'Target responder record not found.'),
      };
    }

    return { responder };
  }

  async processLocationUpdate(
    user: AuthenticatedUser,
    input: ResponderLocationUpdateInput,
    options?: { skipDedupe?: boolean },
  ): Promise<AckResponse<GpsProcessResult>> {
    const rawObj =
      input && typeof input === 'object' ? (input as Partial<ResponderLocationUpdateInput>) : undefined;
    const rawEventId = typeof rawObj?.eventId === 'string' ? rawObj.eventId : undefined;

    try {
      // 1. Authorization & anti-impersonation
      const requestedResponderId =
        typeof rawObj?.responderId === 'string' ? rawObj.responderId : undefined;
      const authResult = await this.resolveAuthorizedResponder(user, requestedResponderId);
      if (authResult.error || !authResult.responder) {
        return {
          ...(authResult.error ?? this.failure('FORBIDDEN', 'Unauthorized responder access.')),
          eventId: rawEventId,
        };
      }
      const responder = authResult.responder;

      // 2. Consent & active-duty gate
      if (!responder.trackingConsent || !responder.activeDuty) {
        return this.failure(
          'TRACKING_NOT_PERMITTED',
          'GPS tracking requires both activeDuty=true and trackingConsent=true.',
          rawEventId,
        );
      }

      // 3. Payload validation (accuracy threshold, finite coordinates, timestamps, clock skew & staleness)
      if (!rawObj) {
        return this.failure('VALIDATION_ERROR', 'Location update payload must be an object.');
      }

      const rawAccuracy = rawObj.accuracyMeters;
      if (typeof rawAccuracy !== 'number' || !Number.isFinite(rawAccuracy) || rawAccuracy <= 0) {
        return this.failure(
          'VALIDATION_ERROR',
          'accuracyMeters must be a positive finite number.',
          rawEventId,
        );
      }

      if (rawAccuracy > this.env.GPS_MAX_ACCURACY_METERS) {
        return this.failure(
          'INACCURATE_GPS',
          `GPS accuracy ${rawAccuracy}m exceeds maximum threshold of ${this.env.GPS_MAX_ACCURACY_METERS}m.`,
          rawEventId,
        );
      }

      const parsedResult = gpsPayloadSchema.safeParse(rawObj);
      if (!parsedResult.success) {
        const message = parsedResult.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ');
        return this.failure('VALIDATION_ERROR', `Invalid GPS payload: ${message}`, rawEventId);
      }
      const parsed = parsedResult.data;

      const nowDate = this.now();
      const nowMs = nowDate.getTime();
      const nowIso = nowDate.toISOString();

      const recordedMs = Date.parse(parsed.recordedAt);
      const envelopeMs = Date.parse(parsed.timestamp);
      if (!Number.isFinite(recordedMs) || !Number.isFinite(envelopeMs)) {
        return this.failure('VALIDATION_ERROR', 'Invalid ISO timestamp in GPS payload.', parsed.eventId);
      }

      const maxSkewMs = this.env.GPS_MAX_CLOCK_SKEW_SECONDS * 1000;
      if (recordedMs - nowMs > maxSkewMs) {
        return this.failure(
          'VALIDATION_ERROR',
          `recordedAt exceeds maximum allowed future clock skew (${this.env.GPS_MAX_CLOCK_SKEW_SECONDS}s).`,
          parsed.eventId,
        );
      }

      const staleThresholdMs = this.env.GPS_STALE_THRESHOLD_SECONDS * 1000;
      if (nowMs - recordedMs > staleThresholdMs) {
        return this.failure(
          'STALE_OR_OUT_OF_ORDER',
          `Incoming GPS sample is stale (older than ${this.env.GPS_STALE_THRESHOLD_SECONDS}s).`,
          parsed.eventId,
        );
      }

      // 4. Rate limiting
      const rateLimit = await this.stateStore.consumeRateLimit(
        'gps',
        responder.id,
        this.env.GPS_RATE_LIMIT_MAX_UPDATES,
        this.env.GPS_RATE_LIMIT_WINDOW_MS,
      );
      if (!rateLimit.allowed) {
        return this.failure(
          'RATE_LIMITED',
          'GPS update rate limit exceeded for responder.',
          parsed.eventId,
          true,
        );
      }

      // 5. Deduplication & out-of-order rejection
      if (!options?.skipDedupe) {
        const claimed = await this.stateStore.claimEventId(
          parsed.eventId,
          this.env.EVENT_DEDUPE_TTL_SECONDS,
        );
        if (!claimed) {
          return {
            ok: true,
            eventId: parsed.eventId,
            serverTimestamp: nowIso,
            deduplicated: true,
          };
        }
      }

      const latest = await this.stateStore.getLatestLocation(responder.id);
      if (latest) {
        const latestRecordedMs = Date.parse(latest.recordedAt);
        if (Number.isFinite(latestRecordedMs) && recordedMs <= latestRecordedMs) {
          return this.failure(
            'STALE_OR_OUT_OF_ORDER',
            'Out-of-order GPS update: recordedAt must be strictly newer than cached latest location.',
            parsed.eventId,
          );
        }
      }

      const currentPoint = { latitude: parsed.latitude, longitude: parsed.longitude };

      // Decide throttled persistence, broadcast, and geofence checks
      const hasLastPersisted =
        latest !== null &&
        latest.lastPersistedAt !== undefined &&
        latest.lastPersistedLat !== undefined &&
        latest.lastPersistedLng !== undefined;

      const shouldPersist =
        !hasLastPersisted ||
        latest.trackingStatus !== parsed.trackingStatus ||
        nowMs - Date.parse(latest.lastPersistedAt!) >= this.env.GPS_MIN_PERSIST_INTERVAL_MS ||
        haversineDistanceMeters(
          { latitude: latest.lastPersistedLat!, longitude: latest.lastPersistedLng! },
          currentPoint,
        ) >= this.env.GPS_MIN_PERSIST_DISTANCE_METERS;

      const shouldBroadcast =
        !latest ||
        latest.lastBroadcastAt === undefined ||
        latest.trackingStatus !== parsed.trackingStatus ||
        latest.assignmentId !== parsed.assignmentId ||
        nowMs - Date.parse(latest.lastBroadcastAt) >= this.env.GPS_MIN_BROADCAST_INTERVAL_MS;

      const hasLastGeofence =
        latest !== null &&
        latest.lastGeofenceCheckLat !== undefined &&
        latest.lastGeofenceCheckLng !== undefined;

      const shouldGeofenceCheck =
        !hasLastGeofence ||
        haversineDistanceMeters(
          { latitude: latest.lastGeofenceCheckLat!, longitude: latest.lastGeofenceCheckLng! },
          currentPoint,
        ) >= this.env.GPS_MIN_GEOFENCE_CHECK_DISTANCE_METERS;

      // 7. Throttled historical persistence
      if (shouldPersist) {
        await this.persistence.saveLocationBreadcrumb({
          eventId: parsed.eventId,
          responderId: responder.id,
          assignmentId: parsed.assignmentId,
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          accuracyMeters: parsed.accuracyMeters,
          speedMps: parsed.speedMps,
          headingDeg: parsed.headingDeg,
          recordedAt: parsed.recordedAt,
        });
      }

      // 6. Update Redis latest location & refresh presence
      const nextLocation: CachedResponderLocation = {
        responderId: responder.id,
        divisionId: responder.divisionId,
        assignmentId: parsed.assignmentId,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        accuracyMeters: parsed.accuracyMeters,
        speedMps: parsed.speedMps,
        headingDeg: parsed.headingDeg,
        recordedAt: parsed.recordedAt,
        receivedAt: nowIso,
        trackingStatus: parsed.trackingStatus,
        lastPersistedAt: shouldPersist ? nowIso : latest?.lastPersistedAt,
        lastPersistedLat: shouldPersist ? parsed.latitude : latest?.lastPersistedLat,
        lastPersistedLng: shouldPersist ? parsed.longitude : latest?.lastPersistedLng,
        lastBroadcastAt: shouldBroadcast ? nowIso : latest?.lastBroadcastAt,
        lastGeofenceCheckLat: shouldGeofenceCheck ? parsed.latitude : latest?.lastGeofenceCheckLat,
        lastGeofenceCheckLng: shouldGeofenceCheck ? parsed.longitude : latest?.lastGeofenceCheckLng,
      };

      await this.stateStore.setLatestLocation(nextLocation);
      await this.stateStore.refreshPresence(responder.id, responder.status);

      // 8. Throttled authorized broadcasts (NEVER to public/citizen rooms)
      const broadcastRooms: string[] = [];
      if (shouldBroadcast) {
        broadcastRooms.push(
          roomName.division(responder.divisionId),
          roomName.responder(responder.id),
        );

        if (parsed.assignmentId && this.resolveIncidentId) {
          const incidentId = await this.resolveIncidentId({
            responderId: responder.id,
            assignmentId: parsed.assignmentId,
          });
          if (incidentId) {
            broadcastRooms.push(roomName.incident(incidentId));
          }
        }

        const broadcastPayload: ResponderLocationBroadcastPayload = {
          eventId: parsed.eventId,
          timestamp: nowIso,
          responderId: responder.id,
          divisionId: responder.divisionId,
          assignmentId: parsed.assignmentId,
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          accuracyMeters: parsed.accuracyMeters,
          speedMps: parsed.speedMps,
          headingDeg: parsed.headingDeg,
          recordedAt: parsed.recordedAt,
          trackingStatus: parsed.trackingStatus,
          isStale: false,
        };

        if (this.onLocationBroadcast) {
          await this.onLocationBroadcast({
            rooms: broadcastRooms,
            payload: broadcastPayload,
          });
        }
      }

      // 9. Throttled geofence trigger callback
      if (shouldGeofenceCheck && this.onGeofenceCheck) {
        await this.onGeofenceCheck({
          responder,
          location: nextLocation,
        });
      }

      return {
        ok: true,
        eventId: parsed.eventId,
        serverTimestamp: nowIso,
        data: {
          responderId: responder.id,
          divisionId: responder.divisionId,
          recordedAt: parsed.recordedAt,
          persisted: shouldPersist,
          broadcasted: shouldBroadcast,
          geofenceChecked: shouldGeofenceCheck,
          broadcastRooms,
        },
      };
    } catch (error) {
      this.logger.error({ err: error, eventId: rawEventId }, 'Unexpected error processing GPS update');
      return this.failure(
        'INTERNAL_ERROR',
        'Internal error while processing GPS location update.',
        rawEventId,
        true,
      );
    }
  }

  /**
   * Detects responders in a division whose latest GPS fix or online presence exceeds GPS_STALE_THRESHOLD_SECONDS.
   */
  async detectStaleLocations(divisionId: string): Promise<StaleLocationInfo[]> {
    const nowMs = this.now().getTime();
    const thresholdSeconds = this.env.GPS_STALE_THRESHOLD_SECONDS;

    const [locations, presences] = await Promise.all([
      this.stateStore.listLatestLocationsForDivision(divisionId),
      this.stateStore.listDivisionPresence(divisionId),
    ]);

    const stale: StaleLocationInfo[] = [];
    const seenResponderIds = new Set<string>();

    for (const loc of locations) {
      seenResponderIds.add(loc.responderId);
      const recordedMs = Date.parse(loc.recordedAt);
      if (!Number.isFinite(recordedMs)) continue;

      const ageSeconds = Math.max(0, Math.floor((nowMs - recordedMs) / 1000));
      if (ageSeconds > thresholdSeconds) {
        stale.push({
          responderId: loc.responderId,
          lastSeenAt: loc.recordedAt,
          ageSeconds,
        });
      }
    }

    for (const presence of presences) {
      if (seenResponderIds.has(presence.responderId)) continue;
      if (!presence.isOnline || presence.status === 'offline' || presence.status === 'unavailable') {
        continue;
      }

      const lastSeenMs = Date.parse(presence.lastSeenAt);
      if (!Number.isFinite(lastSeenMs)) continue;

      const ageSeconds = Math.max(0, Math.floor((nowMs - lastSeenMs) / 1000));
      if (ageSeconds > thresholdSeconds) {
        stale.push({
          responderId: presence.responderId,
          lastSeenAt: presence.lastSeenAt,
          ageSeconds,
        });
      }
    }

    stale.sort((a, b) => b.ageSeconds - a.ageSeconds || a.responderId.localeCompare(b.responderId));
    return stale;
  }

  async runStaleSweepCycle(options: StaleSweepOptions): Promise<Map<string, StaleLocationInfo[]>> {
    const results = new Map<string, StaleLocationInfo[]>();
    const divisionIds =
      typeof options.divisionIds === 'function'
        ? await options.divisionIds()
        : options.divisionIds;

    for (const divisionId of divisionIds) {
      const staleItems = await this.detectStaleLocations(divisionId);
      results.set(divisionId, staleItems);
      if (staleItems.length > 0 && options.onStaleDetected) {
        await options.onStaleDetected(divisionId, staleItems);
      }
    }

    return results;
  }

  startStaleSweep(options: StaleSweepOptions): void {
    this.stopStaleSweep();
    const intervalMs =
      options.intervalMs ?? Math.max(10_000, Math.floor((this.env.GPS_STALE_THRESHOLD_SECONDS * 1000) / 3));

    this.staleSweepTimer = setInterval(() => {
      if (this.staleSweepRunning) return;
      this.staleSweepRunning = true;
      void this.runStaleSweepCycle(options)
        .catch((err) => {
          this.logger.error({ err }, 'Stale GPS sweep cycle failed');
        })
        .finally(() => {
          this.staleSweepRunning = false;
        });
    }, intervalMs);

    this.staleSweepTimer.unref?.();
  }

  stopStaleSweep(): void {
    if (this.staleSweepTimer) {
      clearInterval(this.staleSweepTimer);
      this.staleSweepTimer = null;
    }
  }
}
