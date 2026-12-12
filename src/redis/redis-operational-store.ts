import type Redis from 'ioredis';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env';
import { logger as defaultLogger } from '../config/logger';
import type { ResponderOperationalStatus } from '../contracts/events.contract';
import type {
  BufferedDomainEvent,
  CachedResponderLocation,
  OperationalStateStore,
  RateLimitResult,
  RedisHealthStatus,
  ResponderPresenceState,
} from '../contracts/redis.contract';
import { InMemoryOperationalStore } from './in-memory-operational-store';
import {
  createRedisKeys,
  filterRecoveryEvents,
  resolveRedisTtlConfig,
  type RedisKeyBuilder,
  type RedisTtlConfig,
} from './redis-keys';
import type { RedisManager } from './redis-manager';

export interface RedisOperationalStoreOptions {
  redisManager: RedisManager;
  env?: Partial<AppEnv>;
  keyPrefix?: string;
  ttls?: Partial<RedisTtlConfig>;
  /**
   * Optional fallback store used when Redis is disconnected or errors transiently.
   * Defaults to an `InMemoryOperationalStore` unless `enableFallback: false`.
   */
  fallbackStore?: OperationalStateStore;
  enableFallback?: boolean;
  logger?: Logger;
}

/**
 * Atomic fixed-window rate limiter script.
 * Increments the counter, ensures PEXPIRE is attached on creation (or if missing),
 * and returns `[currentCount, remainingPttlMs]`.
 */
const RATE_LIMIT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  return {current, tonumber(ARGV[1])}
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export class RedisOperationalStore implements OperationalStateStore {
  private readonly redisManager: RedisManager;
  private readonly keys: RedisKeyBuilder;
  private readonly ttls: RedisTtlConfig;
  private readonly fallbackStore: OperationalStateStore | null;
  private readonly logger: Logger;

  private degradedFallbackActive = false;
  private lastFallbackError: string | undefined;

  constructor(options: RedisOperationalStoreOptions) {
    this.redisManager = options.redisManager;
    this.keys = createRedisKeys(options.keyPrefix ?? options.env?.REDIS_KEY_PREFIX);

    const resolvedTtls = resolveRedisTtlConfig(options.env);
    this.ttls = {
      ...resolvedTtls,
      ...options.ttls,
    };

    const enableFallback = options.enableFallback ?? true;
    this.fallbackStore = enableFallback
      ? (options.fallbackStore ??
        new InMemoryOperationalStore({
          env: options.env,
          ttls: this.ttls,
        }))
      : null;

    this.logger = (options.logger ?? defaultLogger).child({
      component: 'redis-operational-store',
      keyPrefix: this.keys.prefix,
    });
  }

  private enterDegradedMode(operation: string, reason: string): void {
    this.lastFallbackError = reason;
    if (this.fallbackStore instanceof InMemoryOperationalStore) {
      this.fallbackStore.setLastError(reason);
    }

    if (!this.degradedFallbackActive) {
      this.degradedFallbackActive = true;
      this.logger.warn(
        { operation, reason, hasFallback: this.fallbackStore !== null },
        'Redis unavailable; degrading operational store to in-memory fallback',
      );
    } else {
      this.logger.debug({ operation, reason }, 'Redis still degraded; using fallback store');
    }
  }

  private markRecovered(): void {
    if (this.degradedFallbackActive) {
      this.degradedFallbackActive = false;
      this.lastFallbackError = undefined;
      this.logger.info('Redis operational store recovered from degraded mode');
    }
  }

  private async executeWithFallback<T>(
    operation: string,
    redisFn: (client: Redis) => Promise<T>,
    fallbackFn: (fallback: OperationalStateStore) => Promise<T>,
  ): Promise<T> {
    if (!this.redisManager.isReady()) {
      this.enterDegradedMode(operation, 'Redis client is not ready');
      if (this.fallbackStore) {
        return fallbackFn(this.fallbackStore);
      }
      throw new Error(`Redis client is not ready for operation: ${operation}`);
    }

    try {
      const result = await redisFn(this.redisManager.getCommandClient());
      this.markRecovered();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.enterDegradedMode(operation, message);
      if (this.fallbackStore) {
        return fallbackFn(this.fallbackStore);
      }
      throw err;
    }
  }

  async getHealth(): Promise<RedisHealthStatus> {
    const health = await this.redisManager.getHealth();
    if (health.connected && !health.degraded) {
      this.markRecovered();
      return health;
    }
    return {
      connected: health.connected,
      status: health.status,
      degraded: health.degraded || this.degradedFallbackActive,
      lastError: health.lastError ?? this.lastFallbackError,
    };
  }

  async markSocketConnected(params: {
    responderId: string;
    userId: string;
    divisionId: string;
    socketId: string;
    status?: ResponderOperationalStatus;
  }): Promise<ResponderPresenceState> {
    return this.executeWithFallback(
      'markSocketConnected',
      async (client) => {
        const presenceKey = this.keys.presence(params.responderId);
        const socketsKey = this.keys.presenceSockets(params.responderId);
        const divisionKey = this.keys.presenceDivision(params.divisionId);

        const readAndTrack = client.pipeline();
        readAndTrack.get(presenceKey);
        readAndTrack.sadd(socketsKey, params.socketId);
        readAndTrack.expire(socketsKey, this.ttls.presenceSeconds);
        readAndTrack.scard(socketsKey);
        const replies = await readAndTrack.exec();

        const rawExisting = (replies?.[0]?.[1] as string | null | undefined) ?? null;
        const existing = safeJsonParse<ResponderPresenceState>(rawExisting);
        const socketCountRaw = Number(replies?.[3]?.[1] ?? 1);
        const socketCount = Number.isFinite(socketCountRaw) && socketCountRaw > 0 ? socketCountRaw : 1;

        const resolvedStatus: ResponderOperationalStatus =
          params.status ??
          (existing && existing.status !== 'offline' ? existing.status : 'available');

        const state: ResponderPresenceState = {
          responderId: params.responderId,
          userId: params.userId,
          divisionId: params.divisionId,
          isOnline: resolvedStatus !== 'offline',
          status: resolvedStatus,
          lastSeenAt: new Date().toISOString(),
          socketCount,
        };

        const persist = client.pipeline();
        persist.set(presenceKey, JSON.stringify(state), 'EX', this.ttls.presenceSeconds);
        if (existing && existing.divisionId !== params.divisionId) {
          persist.srem(this.keys.presenceDivision(existing.divisionId), params.responderId);
        }
        persist.sadd(divisionKey, params.responderId);
        persist.expire(divisionKey, this.ttls.divisionIndexSeconds);
        await persist.exec();

        return state;
      },
      (fallback) => fallback.markSocketConnected(params),
    );
  }

  async markSocketDisconnected(params: {
    responderId: string;
    socketId: string;
  }): Promise<ResponderPresenceState | null> {
    return this.executeWithFallback(
      'markSocketDisconnected',
      async (client) => {
        const presenceKey = this.keys.presence(params.responderId);
        const socketsKey = this.keys.presenceSockets(params.responderId);

        const readAndUntrack = client.pipeline();
        readAndUntrack.get(presenceKey);
        readAndUntrack.srem(socketsKey, params.socketId);
        readAndUntrack.scard(socketsKey);
        const replies = await readAndUntrack.exec();

        const rawExisting = (replies?.[0]?.[1] as string | null | undefined) ?? null;
        const existing = safeJsonParse<ResponderPresenceState>(rawExisting);
        if (!existing) {
          return null;
        }

        const remainingRaw = Number(replies?.[2]?.[1] ?? 0);
        const socketCount = Number.isFinite(remainingRaw) && remainingRaw > 0 ? remainingRaw : 0;

        const updated: ResponderPresenceState = {
          ...existing,
          socketCount,
          isOnline: socketCount > 0 ? existing.status !== 'offline' : false,
          status: socketCount > 0 ? existing.status : 'offline',
          lastSeenAt: new Date().toISOString(),
        };

        const persist = client.pipeline();
        persist.set(presenceKey, JSON.stringify(updated), 'EX', this.ttls.presenceSeconds);
        if (socketCount > 0) {
          persist.expire(socketsKey, this.ttls.presenceSeconds);
        } else {
          persist.del(socketsKey);
        }
        persist.expire(
          this.keys.presenceDivision(existing.divisionId),
          this.ttls.divisionIndexSeconds,
        );
        await persist.exec();

        return updated;
      },
      (fallback) => fallback.markSocketDisconnected(params),
    );
  }

  async refreshPresence(responderId: string, status?: ResponderOperationalStatus): Promise<void> {
    return this.executeWithFallback(
      'refreshPresence',
      async (client) => {
        const presenceKey = this.keys.presence(responderId);
        const socketsKey = this.keys.presenceSockets(responderId);

        const existing = safeJsonParse<ResponderPresenceState>(await client.get(presenceKey));
        if (!existing) {
          return;
        }

        const nextStatus = status ?? existing.status;
        const nextIsOnline =
          status !== undefined
            ? status === 'offline'
              ? false
              : existing.socketCount > 0 || existing.isOnline
            : existing.isOnline;

        const updated: ResponderPresenceState = {
          ...existing,
          status: nextStatus,
          isOnline: nextIsOnline,
          lastSeenAt: new Date().toISOString(),
        };

        const persist = client.pipeline();
        persist.set(presenceKey, JSON.stringify(updated), 'EX', this.ttls.presenceSeconds);
        persist.expire(socketsKey, this.ttls.presenceSeconds);
        persist.expire(
          this.keys.presenceDivision(existing.divisionId),
          this.ttls.divisionIndexSeconds,
        );
        await persist.exec();
      },
      (fallback) => fallback.refreshPresence(responderId, status),
    );
  }

  async getPresence(responderId: string): Promise<ResponderPresenceState | null> {
    return this.executeWithFallback(
      'getPresence',
      async (client) => {
        const raw = await client.get(this.keys.presence(responderId));
        return safeJsonParse<ResponderPresenceState>(raw);
      },
      (fallback) => fallback.getPresence(responderId),
    );
  }

  async listDivisionPresence(divisionId: string): Promise<ResponderPresenceState[]> {
    return this.executeWithFallback(
      'listDivisionPresence',
      async (client) => {
        const divisionKey = this.keys.presenceDivision(divisionId);
        const responderIds = await client.smembers(divisionKey);
        if (responderIds.length === 0) {
          return [];
        }

        const rawValues = await client.mget(responderIds.map((id) => this.keys.presence(id)));
        const active: ResponderPresenceState[] = [];
        const staleIds: string[] = [];

        responderIds.forEach((responderId, index) => {
          const parsed = safeJsonParse<ResponderPresenceState>(rawValues[index] ?? null);
          if (!parsed || parsed.divisionId !== divisionId) {
            staleIds.push(responderId);
            return;
          }
          active.push(parsed);
        });

        if (staleIds.length > 0) {
          await client.srem(divisionKey, ...staleIds);
        }

        return active;
      },
      (fallback) => fallback.listDivisionPresence(divisionId),
    );
  }

  async setLatestLocation(location: CachedResponderLocation): Promise<void> {
    return this.executeWithFallback(
      'setLatestLocation',
      async (client) => {
        const gpsKey = this.keys.gpsLatest(location.responderId);
        const divisionKey = this.keys.gpsDivision(location.divisionId);

        const existing = safeJsonParse<CachedResponderLocation>(await client.get(gpsKey));

        const persist = client.pipeline();
        persist.set(gpsKey, JSON.stringify(location), 'EX', this.ttls.gpsLatestSeconds);
        if (existing && existing.divisionId !== location.divisionId) {
          persist.srem(this.keys.gpsDivision(existing.divisionId), location.responderId);
        }
        persist.sadd(divisionKey, location.responderId);
        persist.expire(divisionKey, this.ttls.divisionIndexSeconds);
        await persist.exec();
      },
      (fallback) => fallback.setLatestLocation(location),
    );
  }

  async getLatestLocation(responderId: string): Promise<CachedResponderLocation | null> {
    return this.executeWithFallback(
      'getLatestLocation',
      async (client) => {
        const raw = await client.get(this.keys.gpsLatest(responderId));
        return safeJsonParse<CachedResponderLocation>(raw);
      },
      (fallback) => fallback.getLatestLocation(responderId),
    );
  }

  async listLatestLocationsForDivision(divisionId: string): Promise<CachedResponderLocation[]> {
    return this.executeWithFallback(
      'listLatestLocationsForDivision',
      async (client) => {
        const divisionKey = this.keys.gpsDivision(divisionId);
        const responderIds = await client.smembers(divisionKey);
        if (responderIds.length === 0) {
          return [];
        }

        const rawValues = await client.mget(responderIds.map((id) => this.keys.gpsLatest(id)));
        const active: CachedResponderLocation[] = [];
        const staleIds: string[] = [];

        responderIds.forEach((responderId, index) => {
          const parsed = safeJsonParse<CachedResponderLocation>(rawValues[index] ?? null);
          if (!parsed || parsed.divisionId !== divisionId) {
            staleIds.push(responderId);
            return;
          }
          active.push(parsed);
        });

        if (staleIds.length > 0) {
          await client.srem(divisionKey, ...staleIds);
        }

        return active;
      },
      (fallback) => fallback.listLatestLocationsForDivision(divisionId),
    );
  }

  async claimEventId(
    eventId: string,
    ttlSeconds: number = this.ttls.dedupeSeconds,
  ): Promise<boolean> {
    const safeTtl = Math.max(1, Math.floor(ttlSeconds));
    return this.executeWithFallback(
      'claimEventId',
      async (client) => {
        const result = await client.set(this.keys.dedupe(eventId), '1', 'EX', safeTtl, 'NX');
        return result === 'OK';
      },
      (fallback) => fallback.claimEventId(eventId, safeTtl),
    );
  }

  async consumeRateLimit(
    scope: string,
    identifier: string,
    limit: number,
    windowMs: number,
  ): Promise<RateLimitResult> {
    const safeWindowMs = Math.max(1, Math.floor(windowMs));
    return this.executeWithFallback(
      'consumeRateLimit',
      async (client) => {
        const key = this.keys.rateLimit(scope, identifier);
        const raw = (await client.eval(RATE_LIMIT_LUA, 1, key, safeWindowMs)) as [
          number | string,
          number | string,
        ];

        const count = Number(raw?.[0] ?? 1);
        const pttlMs = Math.max(0, Number(raw?.[1] ?? safeWindowMs));

        return {
          allowed: count <= limit,
          remaining: Math.max(0, limit - count),
          resetAtMs: Date.now() + pttlMs,
        };
      },
      (fallback) => fallback.consumeRateLimit(scope, identifier, limit, safeWindowMs),
    );
  }

  async getGeofenceMembership(entityKey: string, geofenceId: string): Promise<boolean | null> {
    return this.executeWithFallback(
      'getGeofenceMembership',
      async (client) => {
        const raw = await client.get(this.keys.geofenceState(entityKey, geofenceId));
        if (raw === null) {
          return null;
        }
        if (raw === '1' || raw === 'true') {
          return true;
        }
        if (raw === '0' || raw === 'false') {
          return false;
        }
        return null;
      },
      (fallback) => fallback.getGeofenceMembership(entityKey, geofenceId),
    );
  }

  async setGeofenceMembership(
    entityKey: string,
    geofenceId: string,
    isInside: boolean,
    ttlSeconds: number = this.ttls.geofenceStateSeconds,
  ): Promise<void> {
    const safeTtl = Math.max(1, Math.floor(ttlSeconds));
    return this.executeWithFallback(
      'setGeofenceMembership',
      async (client) => {
        await client.set(
          this.keys.geofenceState(entityKey, geofenceId),
          isInside ? '1' : '0',
          'EX',
          safeTtl,
        );
      },
      (fallback) => fallback.setGeofenceMembership(entityKey, geofenceId, isInside, safeTtl),
    );
  }

  async appendRecoveryEvent(event: BufferedDomainEvent): Promise<void> {
    return this.executeWithFallback(
      'appendRecoveryEvent',
      async (client) => {
        const key = this.keys.recovery(event.room);
        const maxBuffer = Math.max(1, this.ttls.recoveryBufferSize);

        const tx = client.multi();
        tx.rpush(key, JSON.stringify(event));
        tx.ltrim(key, -maxBuffer, -1);
        tx.expire(key, this.ttls.recoverySeconds);
        await tx.exec();
      },
      (fallback) => fallback.appendRecoveryEvent(event),
    );
  }

  async getRecoveryEvents(
    room: string,
    options?: { sinceTimestamp?: string; lastEventId?: string; limit?: number },
  ): Promise<BufferedDomainEvent[]> {
    return this.executeWithFallback(
      'getRecoveryEvents',
      async (client) => {
        const key = this.keys.recovery(room);
        const rawItems = await client.lrange(key, 0, -1);
        if (rawItems.length === 0) {
          return [];
        }

        const parsed: BufferedDomainEvent[] = [];
        for (const raw of rawItems) {
          const item = safeJsonParse<BufferedDomainEvent>(raw);
          if (item && typeof item.eventId === 'string' && typeof item.timestamp === 'string') {
            parsed.push(item);
          }
        }

        return filterRecoveryEvents(parsed, options);
      },
      (fallback) => fallback.getRecoveryEvents(room, options),
    );
  }
}
