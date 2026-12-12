import type { AppEnv } from '../config/env';
import type { BufferedDomainEvent } from '../contracts/redis.contract';

export const DEFAULT_REDIS_KEY_PREFIX = 'gs';

/**
 * Default TTLs (in seconds) and buffer sizing for Redis operational keys.
 * Overridden at runtime by values from `AppEnv` when provided.
 */
export const REDIS_TTL_DEFAULTS = {
  /** Responder online/socket presence record TTL (`GPS_PRESENCE_TTL_SECONDS`). */
  presenceSeconds: 60,
  /** Division responder index set TTL; kept >= presence & GPS TTLs and refreshed on writes. */
  divisionIndexSeconds: 600,
  /** Latest responder GPS coordinate cache TTL (`GPS_REDIS_TTL_SECONDS`). */
  gpsLatestSeconds: 300,
  /** Event idempotency / deduplication key TTL (`EVENT_DEDUPE_TTL_SECONDS`). */
  dedupeSeconds: 3600,
  /** Geofence inside/outside transition state retention TTL (24 hours). */
  geofenceStateSeconds: 86400,
  /** Per-room missed-event recovery list TTL (`EVENT_RECOVERY_TTL_SECONDS`). */
  recoverySeconds: 1800,
  /** Maximum events retained per room in the recovery list (`EVENT_RECOVERY_BUFFER_SIZE`). */
  recoveryBufferSize: 200,
} as const;

export interface RedisTtlConfig {
  presenceSeconds: number;
  divisionIndexSeconds: number;
  gpsLatestSeconds: number;
  dedupeSeconds: number;
  geofenceStateSeconds: number;
  recoverySeconds: number;
  recoveryBufferSize: number;
}

export function resolveRedisTtlConfig(env?: Partial<AppEnv>): RedisTtlConfig {
  const presenceSeconds = env?.GPS_PRESENCE_TTL_SECONDS ?? REDIS_TTL_DEFAULTS.presenceSeconds;
  const gpsLatestSeconds = env?.GPS_REDIS_TTL_SECONDS ?? REDIS_TTL_DEFAULTS.gpsLatestSeconds;

  return {
    presenceSeconds,
    divisionIndexSeconds: Math.max(
      REDIS_TTL_DEFAULTS.divisionIndexSeconds,
      presenceSeconds * 2,
      gpsLatestSeconds * 2,
    ),
    gpsLatestSeconds,
    dedupeSeconds: env?.EVENT_DEDUPE_TTL_SECONDS ?? REDIS_TTL_DEFAULTS.dedupeSeconds,
    geofenceStateSeconds: REDIS_TTL_DEFAULTS.geofenceStateSeconds,
    recoverySeconds: env?.EVENT_RECOVERY_TTL_SECONDS ?? REDIS_TTL_DEFAULTS.recoverySeconds,
    recoveryBufferSize: env?.EVENT_RECOVERY_BUFFER_SIZE ?? REDIS_TTL_DEFAULTS.recoveryBufferSize,
  };
}

export function normalizeKeyPrefix(prefix?: string): string {
  const trimmed = (prefix ?? DEFAULT_REDIS_KEY_PREFIX).trim().replace(/:+$/, '');
  return trimmed.length > 0 ? trimmed : DEFAULT_REDIS_KEY_PREFIX;
}

export function buildPresenceKey(
  responderId: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:presence:${responderId}`;
}

export function buildPresenceSocketsKey(
  responderId: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:presence:sockets:${responderId}`;
}

export function buildPresenceDivisionKey(
  divisionId: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:presence:division:${divisionId}`;
}

export function buildGpsLatestKey(
  responderId: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:gps:latest:${responderId}`;
}

export function buildGpsDivisionKey(
  divisionId: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:gps:division:${divisionId}`;
}

export function buildDedupeKey(
  eventId: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:dedupe:${eventId}`;
}

export function buildRateLimitKey(
  scope: string,
  identifier: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:ratelimit:${scope}:${identifier}`;
}

export function buildGeofenceStateKey(
  entityKey: string,
  geofenceId: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:geofence:state:${entityKey}:${geofenceId}`;
}

export function buildRecoveryKey(
  room: string,
  prefix: string = DEFAULT_REDIS_KEY_PREFIX,
): string {
  return `${normalizeKeyPrefix(prefix)}:recovery:${room}`;
}

export interface RedisKeyBuilder {
  readonly prefix: string;
  presence(responderId: string): string;
  presenceSockets(responderId: string): string;
  presenceDivision(divisionId: string): string;
  gpsLatest(responderId: string): string;
  gpsDivision(divisionId: string): string;
  dedupe(eventId: string): string;
  rateLimit(scope: string, identifier: string): string;
  geofenceState(entityKey: string, geofenceId: string): string;
  recovery(room: string): string;
}

export function createRedisKeys(prefix: string = DEFAULT_REDIS_KEY_PREFIX): RedisKeyBuilder {
  const normalized = normalizeKeyPrefix(prefix);
  return {
    prefix: normalized,
    presence: (responderId) => buildPresenceKey(responderId, normalized),
    presenceSockets: (responderId) => buildPresenceSocketsKey(responderId, normalized),
    presenceDivision: (divisionId) => buildPresenceDivisionKey(divisionId, normalized),
    gpsLatest: (responderId) => buildGpsLatestKey(responderId, normalized),
    gpsDivision: (divisionId) => buildGpsDivisionKey(divisionId, normalized),
    dedupe: (eventId) => buildDedupeKey(eventId, normalized),
    rateLimit: (scope, identifier) => buildRateLimitKey(scope, identifier, normalized),
    geofenceState: (entityKey, geofenceId) => buildGeofenceStateKey(entityKey, geofenceId, normalized),
    recovery: (room) => buildRecoveryKey(room, normalized),
  };
}

/**
 * Filters a chronologically ordered recovery buffer using `lastEventId` (preferred exact cursor)
 * or `sinceTimestamp` fallback, and applies an optional result cap.
 */
export function filterRecoveryEvents(
  events: readonly BufferedDomainEvent[],
  options?: { sinceTimestamp?: string; lastEventId?: string; limit?: number },
): BufferedDomainEvent[] {
  if (events.length === 0) {
    return [];
  }

  if (options?.limit !== undefined && options.limit <= 0) {
    return [];
  }

  let sliced: readonly BufferedDomainEvent[] = events;
  let usedCursor = false;

  if (options?.lastEventId) {
    const idx = events.findIndex((event) => event.eventId === options.lastEventId);
    if (idx >= 0) {
      sliced = events.slice(idx + 1);
      usedCursor = true;
    }
  }

  if (!usedCursor && options?.sinceTimestamp) {
    const sinceMs = Date.parse(options.sinceTimestamp);
    if (!Number.isNaN(sinceMs)) {
      sliced = events.filter((event) => Date.parse(event.timestamp) > sinceMs);
      usedCursor = true;
    }
  }

  if (options?.limit !== undefined) {
    const limit = Math.floor(options.limit);
    sliced = usedCursor ? sliced.slice(0, limit) : sliced.slice(-limit);
  }

  return sliced.map((event) => ({ ...event }));
}
