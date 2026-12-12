import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { BufferedDomainEvent, CachedResponderLocation } from '../../src/contracts/redis.contract';
import { InMemoryOperationalStore } from '../../src/redis/in-memory-operational-store';
import {
  createRedisKeys,
  filterRecoveryEvents,
  REDIS_TTL_DEFAULTS,
  resolveRedisTtlConfig,
} from '../../src/redis/redis-keys';
import { RedisManager } from '../../src/redis/redis-manager';
import { RedisOperationalStore } from '../../src/redis/redis-operational-store';

function getClosedLocalPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Failed to acquire ephemeral port')));
        return;
      }
      const { port } = addr;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

function makeSampleLocation(
  responderId: string,
  divisionId = 'div-similipal',
  overrides: Partial<CachedResponderLocation> = {},
): CachedResponderLocation {
  return {
    responderId,
    divisionId,
    latitude: 21.965,
    longitude: 86.08,
    accuracyMeters: 12,
    recordedAt: '2026-01-01T10:00:00.000Z',
    receivedAt: '2026-01-01T10:00:01.000Z',
    trackingStatus: 'active',
    ...overrides,
  };
}

function makeRecoveryEvent(
  eventId: string,
  room: string,
  timestamp: string,
): BufferedDomainEvent {
  return {
    eventId,
    eventName: 'incident:updated',
    room,
    timestamp,
    payload: { eventId },
  };
}

describe('Redis Keys, InMemoryOperationalStore, and Redis Graceful Degradation', () => {
  const managersToClose: RedisManager[] = [];

  afterEach(async () => {
    for (const manager of managersToClose.splice(0)) {
      await manager.shutdown();
    }
  });

  describe('redis-keys', () => {
    it('builds normalized Redis keys with default and custom prefixes', () => {
      const defaultKeys = createRedisKeys();
      expect(defaultKeys.prefix).toBe('gs');
      expect(defaultKeys.presence('r1')).toBe('gs:presence:r1');
      expect(defaultKeys.presenceSockets('r1')).toBe('gs:presence:sockets:r1');
      expect(defaultKeys.presenceDivision('d1')).toBe('gs:presence:division:d1');
      expect(defaultKeys.gpsLatest('r1')).toBe('gs:gps:latest:r1');
      expect(defaultKeys.gpsDivision('d1')).toBe('gs:gps:division:d1');
      expect(defaultKeys.dedupe('ev-1')).toBe('gs:dedupe:ev-1');
      expect(defaultKeys.rateLimit('gps', 'r1')).toBe('gs:ratelimit:gps:r1');
      expect(defaultKeys.geofenceState('responder:r1', 'gf-1')).toBe(
        'gs:geofence:state:responder:r1:gf-1',
      );
      expect(defaultKeys.recovery('division:d1')).toBe('gs:recovery:division:d1');

      const trimmedKeys = createRedisKeys('  odisha::: ');
      expect(trimmedKeys.prefix).toBe('odisha');
      expect(trimmedKeys.gpsLatest('r2')).toBe('odisha:gps:latest:r2');

      const blankFallbackKeys = createRedisKeys('   ');
      expect(blankFallbackKeys.prefix).toBe('gs');
    });

    it('resolves TTL config with defaults and guarantees divisionIndexSeconds >= 2x presence/gps', () => {
      const defaults = resolveRedisTtlConfig();
      expect(defaults.presenceSeconds).toBe(REDIS_TTL_DEFAULTS.presenceSeconds);
      expect(defaults.gpsLatestSeconds).toBe(REDIS_TTL_DEFAULTS.gpsLatestSeconds);
      expect(defaults.divisionIndexSeconds).toBe(REDIS_TTL_DEFAULTS.divisionIndexSeconds);

      const custom = resolveRedisTtlConfig({
        GPS_PRESENCE_TTL_SECONDS: 400,
        GPS_REDIS_TTL_SECONDS: 500,
        EVENT_DEDUPE_TTL_SECONDS: 7200,
        EVENT_RECOVERY_TTL_SECONDS: 900,
        EVENT_RECOVERY_BUFFER_SIZE: 50,
      });
      expect(custom.presenceSeconds).toBe(400);
      expect(custom.gpsLatestSeconds).toBe(500);
      expect(custom.divisionIndexSeconds).toBe(1000);
      expect(custom.dedupeSeconds).toBe(7200);
      expect(custom.recoverySeconds).toBe(900);
      expect(custom.recoveryBufferSize).toBe(50);
    });

    it('filters recovery events by lastEventId, sinceTimestamp, and limit', () => {
      const events: BufferedDomainEvent[] = [
        makeRecoveryEvent('ev-1', 'division:d1', '2026-01-01T10:00:00.000Z'),
        makeRecoveryEvent('ev-2', 'division:d1', '2026-01-01T10:01:00.000Z'),
        makeRecoveryEvent('ev-3', 'division:d1', '2026-01-01T10:02:00.000Z'),
        makeRecoveryEvent('ev-4', 'division:d1', '2026-01-01T10:03:00.000Z'),
      ];

      expect(filterRecoveryEvents([], { limit: 10 })).toEqual([]);
      expect(filterRecoveryEvents(events, { limit: 0 })).toEqual([]);

      // Exact lastEventId cursor returns subsequent events
      expect(
        filterRecoveryEvents(events, { lastEventId: 'ev-2' }).map((e) => e.eventId),
      ).toEqual(['ev-3', 'ev-4']);

      // lastEventId cursor + limit takes from head of remaining slice
      expect(
        filterRecoveryEvents(events, { lastEventId: 'ev-1', limit: 2 }).map((e) => e.eventId),
      ).toEqual(['ev-2', 'ev-3']);

      // Unknown lastEventId falls back to sinceTimestamp
      expect(
        filterRecoveryEvents(events, {
          lastEventId: 'missing-id',
          sinceTimestamp: '2026-01-01T10:01:00.000Z',
        }).map((e) => e.eventId),
      ).toEqual(['ev-3', 'ev-4']);

      // No cursor + limit returns tail N events
      expect(filterRecoveryEvents(events, { limit: 2 }).map((e) => e.eventId)).toEqual([
        'ev-3',
        'ev-4',
      ]);
    });
  });

  describe('InMemoryOperationalStore', () => {
    it('tracks multi-socket presence and transitions offline only when last socket disconnects', async () => {
      let currentMs = 1_700_000_000_000;
      const store = new InMemoryOperationalStore({
        now: () => currentMs,
        ttls: { presenceSeconds: 60 },
      });

      const s1 = await store.markSocketConnected({
        responderId: 'resp-1',
        userId: 'user-1',
        divisionId: 'div-a',
        socketId: 'sock-1',
      });
      expect(s1.isOnline).toBe(true);
      expect(s1.status).toBe('available');
      expect(s1.socketCount).toBe(1);

      currentMs += 1000;
      const s2 = await store.markSocketConnected({
        responderId: 'resp-1',
        userId: 'user-1',
        divisionId: 'div-a',
        socketId: 'sock-2',
        status: 'dispatched',
      });
      expect(s2.socketCount).toBe(2);
      expect(s2.status).toBe('dispatched');
      expect(s2.isOnline).toBe(true);

      const afterFirstDisconnect = await store.markSocketDisconnected({
        responderId: 'resp-1',
        socketId: 'sock-1',
      });
      expect(afterFirstDisconnect?.socketCount).toBe(1);
      expect(afterFirstDisconnect?.isOnline).toBe(true);
      expect(afterFirstDisconnect?.status).toBe('dispatched');

      const afterLastDisconnect = await store.markSocketDisconnected({
        responderId: 'resp-1',
        socketId: 'sock-2',
      });
      expect(afterLastDisconnect?.socketCount).toBe(0);
      expect(afterLastDisconnect?.isOnline).toBe(false);
      expect(afterLastDisconnect?.status).toBe('offline');

      expect(
        await store.markSocketDisconnected({ responderId: 'unknown', socketId: 'sock-x' }),
      ).toBeNull();
    });

    it('expires presence, GPS, dedupe, geofence, and recovery entries using injectable now', async () => {
      let currentMs = 1_700_000_000_000;
      const store = new InMemoryOperationalStore({
        now: () => currentMs,
        ttls: {
          presenceSeconds: 10,
          gpsLatestSeconds: 20,
          dedupeSeconds: 15,
          geofenceStateSeconds: 30,
          recoverySeconds: 25,
          recoveryBufferSize: 3,
        },
      });

      await store.markSocketConnected({
        responderId: 'resp-1',
        userId: 'user-1',
        divisionId: 'div-a',
        socketId: 'sock-1',
      });
      await store.setLatestLocation(makeSampleLocation('resp-1', 'div-a'));
      expect(await store.claimEventId('ev-100')).toBe(true);
      expect(await store.claimEventId('ev-100')).toBe(false);
      await store.setGeofenceMembership('responder:resp-1', 'gf-1', true);
      await store.appendRecoveryEvent(
        makeRecoveryEvent('rec-1', 'division:div-a', new Date(currentMs).toISOString()),
      );

      // Advance 10s -> presence expired, others still active
      currentMs += 10_000;
      expect(await store.getPresence('resp-1')).toBeNull();
      expect(await store.listDivisionPresence('div-a')).toEqual([]);
      expect(await store.getLatestLocation('resp-1')).not.toBeNull();
      expect(await store.claimEventId('ev-100')).toBe(false);
      expect(await store.getGeofenceMembership('responder:resp-1', 'gf-1')).toBe(true);

      // Advance +5s (15s total) -> dedupe expired
      currentMs += 5_000;
      expect(await store.claimEventId('ev-100')).toBe(true);

      // Advance +5s (20s total) -> GPS expired
      currentMs += 5_000;
      expect(await store.getLatestLocation('resp-1')).toBeNull();
      expect(await store.listLatestLocationsForDivision('div-a')).toEqual([]);

      // Advance +5s (25s total) -> recovery buffer expired
      currentMs += 5_000;
      expect(await store.getRecoveryEvents('division:div-a')).toEqual([]);

      // Advance +5s (30s total) -> geofence membership expired
      currentMs += 5_000;
      expect(await store.getGeofenceMembership('responder:resp-1', 'gf-1')).toBeNull();
    });

    it('caches latest GPS per responder and lists division locations cleanly across division moves', async () => {
      const store = new InMemoryOperationalStore();

      await store.setLatestLocation(makeSampleLocation('resp-1', 'div-a', { latitude: 21.1 }));
      await store.setLatestLocation(makeSampleLocation('resp-2', 'div-a', { latitude: 21.2 }));

      const divAList = await store.listLatestLocationsForDivision('div-a');
      expect(divAList.map((l) => l.responderId).sort()).toEqual(['resp-1', 'resp-2']);

      // Move resp-1 to div-b
      await store.setLatestLocation(makeSampleLocation('resp-1', 'div-b', { latitude: 22.1 }));
      expect((await store.listLatestLocationsForDivision('div-a')).map((l) => l.responderId)).toEqual([
        'resp-2',
      ]);
      expect((await store.listLatestLocationsForDivision('div-b')).map((l) => l.responderId)).toEqual([
        'resp-1',
      ]);
    });

    it('enforces fixed-window rate limits and resets after windowMs', async () => {
      let currentMs = 1_700_000_000_000;
      const store = new InMemoryOperationalStore({ now: () => currentMs });

      const r1 = await store.consumeRateLimit('gps', 'resp-1', 2, 10_000);
      expect(r1).toEqual({ allowed: true, remaining: 1, resetAtMs: currentMs + 10_000 });

      currentMs += 2000;
      const r2 = await store.consumeRateLimit('gps', 'resp-1', 2, 10_000);
      expect(r2).toEqual({ allowed: true, remaining: 0, resetAtMs: 1_700_000_010_000 });

      const r3 = await store.consumeRateLimit('gps', 'resp-1', 2, 10_000);
      expect(r3).toEqual({ allowed: false, remaining: 0, resetAtMs: 1_700_000_010_000 });

      // Advance past window reset
      currentMs = 1_700_000_010_000;
      const r4 = await store.consumeRateLimit('gps', 'resp-1', 2, 10_000);
      expect(r4).toEqual({ allowed: true, remaining: 1, resetAtMs: currentMs + 10_000 });
    });

    it('caps room recovery buffer size and filters by lastEventId / sinceTimestamp', async () => {
      const store = new InMemoryOperationalStore({
        ttls: { recoveryBufferSize: 3, recoverySeconds: 300 },
      });

      await store.appendRecoveryEvent(
        makeRecoveryEvent('ev-1', 'division:similipal', '2026-01-01T10:00:00.000Z'),
      );
      await store.appendRecoveryEvent(
        makeRecoveryEvent('ev-2', 'division:similipal', '2026-01-01T10:01:00.000Z'),
      );
      await store.appendRecoveryEvent(
        makeRecoveryEvent('ev-3', 'division:similipal', '2026-01-01T10:02:00.000Z'),
      );
      await store.appendRecoveryEvent(
        makeRecoveryEvent('ev-4', 'division:similipal', '2026-01-01T10:03:00.000Z'),
      );

      const allRetained = await store.getRecoveryEvents('division:similipal');
      expect(allRetained.map((e) => e.eventId)).toEqual(['ev-2', 'ev-3', 'ev-4']);

      const afterCursor = await store.getRecoveryEvents('division:similipal', {
        lastEventId: 'ev-2',
      });
      expect(afterCursor.map((e) => e.eventId)).toEqual(['ev-3', 'ev-4']);

      const sinceTs = await store.getRecoveryEvents('division:similipal', {
        sinceTimestamp: '2026-01-01T10:02:00.000Z',
      });
      expect(sinceTs.map((e) => e.eventId)).toEqual(['ev-4']);
    });
  });

  describe('RedisManager + RedisOperationalStore graceful degradation', () => {
    it('degrades cleanly without throwing when Redis port is unreachable', async () => {
      const closedPort = await getClosedLocalPort();
      const manager = new RedisManager({
        redisUrl: `redis://127.0.0.1:${closedPort}`,
        connectTimeoutMs: 500,
        maxRetries: 0,
        enableAdapter: false,
      });
      managersToClose.push(manager);

      const connected = await manager.connect();
      expect(connected).toBe(false);
      expect(manager.isReady()).toBe(false);
      expect(manager.getAdapterClients()).toBeNull();

      const managerHealth = await manager.getHealth();
      expect(managerHealth.connected).toBe(false);
      expect(managerHealth.degraded).toBe(true);

      const store = new RedisOperationalStore({
        redisManager: manager,
        keyPrefix: 'gs-test',
      });

      const presence = await store.markSocketConnected({
        responderId: 'resp-alpha',
        userId: 'user-alpha',
        divisionId: 'div-similipal',
        socketId: 'sock-alpha',
      });
      expect(presence.isOnline).toBe(true);
      expect(presence.socketCount).toBe(1);

      await store.setLatestLocation(makeSampleLocation('resp-alpha', 'div-similipal'));
      const cached = await store.getLatestLocation('resp-alpha');
      expect(cached?.latitude).toBe(21.965);

      expect(await store.claimEventId('dedupe-fallback-1')).toBe(true);
      expect(await store.claimEventId('dedupe-fallback-1')).toBe(false);

      const rl = await store.consumeRateLimit('gps', 'resp-alpha', 5, 10_000);
      expect(rl.allowed).toBe(true);
      expect(rl.remaining).toBe(4);

      await store.setGeofenceMembership('responder:resp-alpha', 'gf-1', true);
      expect(await store.getGeofenceMembership('responder:resp-alpha', 'gf-1')).toBe(true);

      await store.appendRecoveryEvent(
        makeRecoveryEvent('ev-r1', 'division:div-similipal', '2026-01-01T10:00:00.000Z'),
      );
      const recovered = await store.getRecoveryEvents('division:div-similipal');
      expect(recovered.map((e) => e.eventId)).toEqual(['ev-r1']);

      const storeHealth = await store.getHealth();
      expect(storeHealth.connected).toBe(false);
      expect(storeHealth.degraded).toBe(true);
    });
  });
});
