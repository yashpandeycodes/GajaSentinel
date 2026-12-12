import type { AppEnv } from '../config/env';
import type { ResponderOperationalStatus } from '../contracts/events.contract';
import type {
  BufferedDomainEvent,
  CachedResponderLocation,
  OperationalStateStore,
  RateLimitResult,
  RedisHealthStatus,
  ResponderPresenceState,
} from '../contracts/redis.contract';
import {
  filterRecoveryEvents,
  resolveRedisTtlConfig,
  type RedisTtlConfig,
} from './redis-keys';

export interface InMemoryOperationalStoreOptions {
  env?: Partial<AppEnv>;
  ttls?: Partial<RedisTtlConfig>;
  now?: () => number;
  lastError?: string;
}

interface ExpiringEntry<T> {
  value: T;
  expiresAtMs: number;
}

interface RateLimitEntry {
  count: number;
  resetAtMs: number;
}

interface RecoveryBufferEntry {
  events: BufferedDomainEvent[];
  expiresAtMs: number;
}

export class InMemoryOperationalStore implements OperationalStateStore {
  private readonly ttls: RedisTtlConfig;
  private readonly now: () => number;
  private lastError: string | undefined;

  private readonly presenceMap = new Map<string, ExpiringEntry<ResponderPresenceState>>();
  private readonly presenceSockets = new Map<string, ExpiringEntry<Set<string>>>();
  private readonly presenceDivisionIndex = new Map<string, Set<string>>();

  private readonly gpsLatestMap = new Map<string, ExpiringEntry<CachedResponderLocation>>();
  private readonly gpsDivisionIndex = new Map<string, Set<string>>();

  private readonly dedupeMap = new Map<string, number>();
  private readonly rateLimitMap = new Map<string, RateLimitEntry>();
  private readonly geofenceMap = new Map<string, ExpiringEntry<boolean>>();
  private readonly recoveryMap = new Map<string, RecoveryBufferEntry>();

  constructor(options: InMemoryOperationalStoreOptions = {}) {
    const resolved = resolveRedisTtlConfig(options.env);
    this.ttls = {
      ...resolved,
      ...options.ttls,
    };
    this.now = options.now ?? (() => Date.now());
    this.lastError = options.lastError;
  }

  setLastError(error?: string): void {
    this.lastError = error;
  }

  clear(): void {
    this.presenceMap.clear();
    this.presenceSockets.clear();
    this.presenceDivisionIndex.clear();
    this.gpsLatestMap.clear();
    this.gpsDivisionIndex.clear();
    this.dedupeMap.clear();
    this.rateLimitMap.clear();
    this.geofenceMap.clear();
    this.recoveryMap.clear();
  }

  private isExpired(expiresAtMs: number, currentMs: number): boolean {
    return expiresAtMs <= currentMs;
  }

  private readActivePresence(responderId: string, currentMs: number): ResponderPresenceState | null {
    const entry = this.presenceMap.get(responderId);
    if (!entry) {
      return null;
    }
    if (this.isExpired(entry.expiresAtMs, currentMs)) {
      this.presenceMap.delete(responderId);
      this.presenceSockets.delete(responderId);
      const divSet = this.presenceDivisionIndex.get(entry.value.divisionId);
      divSet?.delete(responderId);
      return null;
    }
    return entry.value;
  }

  private readActiveSockets(responderId: string, currentMs: number): Set<string> {
    const entry = this.presenceSockets.get(responderId);
    if (!entry) {
      return new Set<string>();
    }
    if (this.isExpired(entry.expiresAtMs, currentMs)) {
      this.presenceSockets.delete(responderId);
      return new Set<string>();
    }
    return entry.value;
  }

  async getHealth(): Promise<RedisHealthStatus> {
    return {
      connected: false,
      status: 'in_memory',
      degraded: true,
      lastError: this.lastError,
    };
  }

  async markSocketConnected(params: {
    responderId: string;
    userId: string;
    divisionId: string;
    socketId: string;
    status?: ResponderOperationalStatus;
  }): Promise<ResponderPresenceState> {
    const currentMs = this.now();
    const expiresAtMs = currentMs + this.ttls.presenceSeconds * 1000;
    const existing = this.readActivePresence(params.responderId, currentMs);

    if (existing && existing.divisionId !== params.divisionId) {
      this.presenceDivisionIndex.get(existing.divisionId)?.delete(params.responderId);
    }

    const sockets = this.readActiveSockets(params.responderId, currentMs);
    sockets.add(params.socketId);
    this.presenceSockets.set(params.responderId, { value: sockets, expiresAtMs });

    const resolvedStatus: ResponderOperationalStatus =
      params.status ??
      (existing && existing.status !== 'offline' ? existing.status : 'available');

    const state: ResponderPresenceState = {
      responderId: params.responderId,
      userId: params.userId,
      divisionId: params.divisionId,
      isOnline: resolvedStatus !== 'offline',
      status: resolvedStatus,
      lastSeenAt: new Date(currentMs).toISOString(),
      socketCount: sockets.size,
    };

    this.presenceMap.set(params.responderId, { value: state, expiresAtMs });

    let divisionSet = this.presenceDivisionIndex.get(params.divisionId);
    if (!divisionSet) {
      divisionSet = new Set<string>();
      this.presenceDivisionIndex.set(params.divisionId, divisionSet);
    }
    divisionSet.add(params.responderId);

    return { ...state };
  }

  async markSocketDisconnected(params: {
    responderId: string;
    socketId: string;
  }): Promise<ResponderPresenceState | null> {
    const currentMs = this.now();
    const existing = this.readActivePresence(params.responderId, currentMs);
    if (!existing) {
      this.presenceSockets.delete(params.responderId);
      return null;
    }

    const expiresAtMs = currentMs + this.ttls.presenceSeconds * 1000;
    const sockets = this.readActiveSockets(params.responderId, currentMs);
    sockets.delete(params.socketId);

    const socketCount = sockets.size;
    if (socketCount > 0) {
      this.presenceSockets.set(params.responderId, { value: sockets, expiresAtMs });
    } else {
      this.presenceSockets.delete(params.responderId);
    }

    const updated: ResponderPresenceState = {
      ...existing,
      socketCount,
      isOnline: socketCount > 0 ? existing.status !== 'offline' : false,
      status: socketCount > 0 ? existing.status : 'offline',
      lastSeenAt: new Date(currentMs).toISOString(),
    };

    this.presenceMap.set(params.responderId, { value: updated, expiresAtMs });
    return { ...updated };
  }

  async refreshPresence(responderId: string, status?: ResponderOperationalStatus): Promise<void> {
    const currentMs = this.now();
    const existing = this.readActivePresence(responderId, currentMs);
    if (!existing) {
      return;
    }

    const expiresAtMs = currentMs + this.ttls.presenceSeconds * 1000;
    const socketsEntry = this.presenceSockets.get(responderId);
    if (socketsEntry && !this.isExpired(socketsEntry.expiresAtMs, currentMs)) {
      socketsEntry.expiresAtMs = expiresAtMs;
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
      lastSeenAt: new Date(currentMs).toISOString(),
    };

    this.presenceMap.set(responderId, { value: updated, expiresAtMs });
  }

  async getPresence(responderId: string): Promise<ResponderPresenceState | null> {
    const currentMs = this.now();
    const active = this.readActivePresence(responderId, currentMs);
    return active ? { ...active } : null;
  }

  async listDivisionPresence(divisionId: string): Promise<ResponderPresenceState[]> {
    const currentMs = this.now();
    const divisionSet = this.presenceDivisionIndex.get(divisionId);
    if (!divisionSet || divisionSet.size === 0) {
      return [];
    }

    const results: ResponderPresenceState[] = [];
    for (const responderId of [...divisionSet]) {
      const state = this.readActivePresence(responderId, currentMs);
      if (!state || state.divisionId !== divisionId) {
        divisionSet.delete(responderId);
        continue;
      }
      results.push({ ...state });
    }

    if (divisionSet.size === 0) {
      this.presenceDivisionIndex.delete(divisionId);
    }

    return results;
  }

  async setLatestLocation(location: CachedResponderLocation): Promise<void> {
    const currentMs = this.now();
    const expiresAtMs = currentMs + this.ttls.gpsLatestSeconds * 1000;

    const previous = this.gpsLatestMap.get(location.responderId);
    if (previous && previous.value.divisionId !== location.divisionId) {
      this.gpsDivisionIndex.get(previous.value.divisionId)?.delete(location.responderId);
    }

    this.gpsLatestMap.set(location.responderId, {
      value: { ...location },
      expiresAtMs,
    });

    let divisionSet = this.gpsDivisionIndex.get(location.divisionId);
    if (!divisionSet) {
      divisionSet = new Set<string>();
      this.gpsDivisionIndex.set(location.divisionId, divisionSet);
    }
    divisionSet.add(location.responderId);
  }

  async getLatestLocation(responderId: string): Promise<CachedResponderLocation | null> {
    const currentMs = this.now();
    const entry = this.gpsLatestMap.get(responderId);
    if (!entry) {
      return null;
    }
    if (this.isExpired(entry.expiresAtMs, currentMs)) {
      this.gpsLatestMap.delete(responderId);
      this.gpsDivisionIndex.get(entry.value.divisionId)?.delete(responderId);
      return null;
    }
    return { ...entry.value };
  }

  async listLatestLocationsForDivision(divisionId: string): Promise<CachedResponderLocation[]> {
    const divisionSet = this.gpsDivisionIndex.get(divisionId);
    if (!divisionSet || divisionSet.size === 0) {
      return [];
    }

    const results: CachedResponderLocation[] = [];
    for (const responderId of [...divisionSet]) {
      const location = await this.getLatestLocation(responderId);
      if (!location || location.divisionId !== divisionId) {
        divisionSet.delete(responderId);
        continue;
      }
      results.push(location);
    }

    if (divisionSet.size === 0) {
      this.gpsDivisionIndex.delete(divisionId);
    }

    return results;
  }

  async claimEventId(
    eventId: string,
    ttlSeconds: number = this.ttls.dedupeSeconds,
  ): Promise<boolean> {
    const currentMs = this.now();
    const existingExpiresAt = this.dedupeMap.get(eventId);
    if (existingExpiresAt !== undefined && !this.isExpired(existingExpiresAt, currentMs)) {
      return false;
    }

    this.dedupeMap.set(eventId, currentMs + Math.max(1, ttlSeconds) * 1000);
    return true;
  }

  async consumeRateLimit(
    scope: string,
    identifier: string,
    limit: number,
    windowMs: number,
  ): Promise<RateLimitResult> {
    const currentMs = this.now();
    const safeWindowMs = Math.max(1, windowMs);
    const key = `${scope}:${identifier}`;
    const existing = this.rateLimitMap.get(key);

    if (!existing || existing.resetAtMs <= currentMs) {
      const resetAtMs = currentMs + safeWindowMs;
      this.rateLimitMap.set(key, { count: 1, resetAtMs });
      return {
        allowed: 1 <= limit,
        remaining: Math.max(0, limit - 1),
        resetAtMs,
      };
    }

    existing.count += 1;
    return {
      allowed: existing.count <= limit,
      remaining: Math.max(0, limit - existing.count),
      resetAtMs: existing.resetAtMs,
    };
  }

  async getGeofenceMembership(entityKey: string, geofenceId: string): Promise<boolean | null> {
    const currentMs = this.now();
    const key = `${entityKey}:${geofenceId}`;
    const entry = this.geofenceMap.get(key);
    if (!entry) {
      return null;
    }
    if (this.isExpired(entry.expiresAtMs, currentMs)) {
      this.geofenceMap.delete(key);
      return null;
    }
    return entry.value;
  }

  async setGeofenceMembership(
    entityKey: string,
    geofenceId: string,
    isInside: boolean,
    ttlSeconds: number = this.ttls.geofenceStateSeconds,
  ): Promise<void> {
    const currentMs = this.now();
    const key = `${entityKey}:${geofenceId}`;
    this.geofenceMap.set(key, {
      value: isInside,
      expiresAtMs: currentMs + Math.max(1, ttlSeconds) * 1000,
    });
  }

  async appendRecoveryEvent(event: BufferedDomainEvent): Promise<void> {
    const currentMs = this.now();
    const expiresAtMs = currentMs + this.ttls.recoverySeconds * 1000;
    const existing = this.recoveryMap.get(event.room);

    const events =
      existing && !this.isExpired(existing.expiresAtMs, currentMs) ? existing.events : [];

    events.push({ ...event });
    const maxBuffer = Math.max(1, this.ttls.recoveryBufferSize);
    const trimmed = events.length > maxBuffer ? events.slice(-maxBuffer) : events;

    this.recoveryMap.set(event.room, {
      events: trimmed,
      expiresAtMs,
    });
  }

  async getRecoveryEvents(
    room: string,
    options?: { sinceTimestamp?: string; lastEventId?: string; limit?: number },
  ): Promise<BufferedDomainEvent[]> {
    const currentMs = this.now();
    const entry = this.recoveryMap.get(room);
    if (!entry) {
      return [];
    }
    if (this.isExpired(entry.expiresAtMs, currentMs)) {
      this.recoveryMap.delete(room);
      return [];
    }

    return filterRecoveryEvents(entry.events, options);
  }
}
