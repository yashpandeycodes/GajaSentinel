import { describe, expect, it, vi } from 'vitest';
import { InMemoryPersistenceAndGeoAdapter } from '../../src/adapters/mock/in-memory-adapters';
import { loadEnv } from '../../src/config/env';
import type { AuthenticatedUser } from '../../src/contracts/auth.contract';
import type {
  ResponderLocationBroadcastPayload,
  ResponderLocationUpdateInput,
} from '../../src/contracts/events.contract';
import type { ResponderRecord } from '../../src/contracts/persistence.contract';
import { GpsTrackingEngine } from '../../src/gps/gps-engine';
import { InMemoryOperationalStore } from '../../src/redis/in-memory-operational-store';

function makeEnv(overrides: Record<string, string | undefined> = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    AUTH_PROVIDER_MODE: 'mock',
    GPS_MAX_ACCURACY_METERS: '150',
    GPS_STALE_THRESHOLD_SECONDS: '90',
    GPS_MAX_CLOCK_SKEW_SECONDS: '30',
    GPS_RATE_LIMIT_WINDOW_MS: '10000',
    GPS_RATE_LIMIT_MAX_UPDATES: '10',
    GPS_MIN_PERSIST_INTERVAL_MS: '5000',
    GPS_MIN_PERSIST_DISTANCE_METERS: '15',
    GPS_MIN_BROADCAST_INTERVAL_MS: '2000',
    GPS_MIN_GEOFENCE_CHECK_DISTANCE_METERS: '20',
    ...overrides,
  });
}

function makeResponderUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    userId: 'user-resp-1',
    role: 'responder',
    divisionId: 'div-similipal',
    responderId: 'resp-alpha-1',
    ...overrides,
  };
}

function makeResponderRecord(overrides: Partial<ResponderRecord> = {}): ResponderRecord {
  return {
    id: 'resp-alpha-1',
    userId: 'user-resp-1',
    teamName: 'Similipal Rapid Alpha',
    divisionId: 'div-similipal',
    status: 'available',
    trackingConsent: true,
    activeDuty: true,
    capabilities: ['tranquilizer_kit'],
    activeAssignmentCount: 0,
    maxWorkload: 2,
    location: { latitude: 21.965, longitude: 86.08 },
    ...overrides,
  };
}

function makeLocationInput(
  nowMs: number,
  overrides: Partial<ResponderLocationUpdateInput> = {},
): ResponderLocationUpdateInput {
  const iso = new Date(nowMs).toISOString();
  return {
    eventId: `gps-ev-${nowMs}`,
    timestamp: iso,
    latitude: 21.9681,
    longitude: 86.0825,
    accuracyMeters: 12,
    recordedAt: iso,
    trackingStatus: 'active',
    speedMps: 4.5,
    headingDeg: 90,
    ...overrides,
  };
}

describe('GpsTrackingEngine', () => {
  it('processes valid GPS update, updates Redis latest cache, persists breadcrumb, and broadcasts strictly to staff rooms', async () => {
    const nowMs = Date.parse('2026-01-15T10:00:00.000Z');
    const env = makeEnv();
    const persistence = new InMemoryPersistenceAndGeoAdapter();
    persistence.responders.set('resp-alpha-1', makeResponderRecord());
    const stateStore = new InMemoryOperationalStore({ now: () => nowMs });

    const broadcasts: Array<{ rooms: string[]; payload: ResponderLocationBroadcastPayload }> = [];
    const geofenceChecks: string[] = [];

    const engine = new GpsTrackingEngine({
      env,
      persistence,
      stateStore,
      now: () => new Date(nowMs),
      resolveIncidentId: async ({ assignmentId }) =>
        assignmentId === 'asgn-1' ? 'inc-99' : null,
      onLocationBroadcast: (args) => {
        broadcasts.push(args);
      },
      onGeofenceCheck: ({ responder }) => {
        geofenceChecks.push(responder.id);
      },
    });

    const input = makeLocationInput(nowMs, { assignmentId: 'asgn-1' });
    const ack = await engine.processLocationUpdate(makeResponderUser(), input);

    expect(ack.ok).toBe(true);
    if (!ack.ok) return;
    expect(ack.data).toMatchObject({
      responderId: 'resp-alpha-1',
      divisionId: 'div-similipal',
      persisted: true,
      broadcasted: true,
      geofenceChecked: true,
    });
    expect(ack.data?.broadcastRooms).toEqual([
      'division:div-similipal',
      'responder:resp-alpha-1',
      'incident:inc-99',
    ]);
    expect(ack.data?.broadcastRooms.some((r) => r.includes(':public'))).toBe(false);

    const cached = await stateStore.getLatestLocation('resp-alpha-1');
    expect(cached).toMatchObject({
      responderId: 'resp-alpha-1',
      latitude: 21.9681,
      longitude: 86.0825,
      trackingStatus: 'active',
    });

    expect(persistence.locationHistory).toHaveLength(1);
    expect(persistence.locationHistory[0].eventId).toBe(input.eventId);

    expect(broadcasts).toHaveLength(1);
    expect(broadcasts[0].rooms).toEqual([
      'division:div-similipal',
      'responder:resp-alpha-1',
      'incident:inc-99',
    ]);
    expect(broadcasts[0].payload.isStale).toBe(false);
    expect(geofenceChecks).toEqual(['resp-alpha-1']);
  });

  it('rejects NaN, Infinity, out-of-range coordinates, malformed timestamps, future skew, stale timestamps, and inaccurate GPS', async () => {
    const nowMs = Date.parse('2026-01-15T10:00:00.000Z');
    const env = makeEnv({
      GPS_MAX_ACCURACY_METERS: '100',
      GPS_STALE_THRESHOLD_SECONDS: '90',
      GPS_MAX_CLOCK_SKEW_SECONDS: '30',
    });
    const persistence = new InMemoryPersistenceAndGeoAdapter();
    persistence.responders.set('resp-alpha-1', makeResponderRecord());
    const stateStore = new InMemoryOperationalStore({ now: () => nowMs });

    const engine = new GpsTrackingEngine({
      env,
      persistence,
      stateStore,
      now: () => new Date(nowMs),
    });
    const user = makeResponderUser();

    const nanRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, { latitude: Number.NaN }),
    );
    expect(nanRes).toMatchObject({ ok: false, errorCode: 'VALIDATION_ERROR' });

    const infRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, { longitude: Number.POSITIVE_INFINITY }),
    );
    expect(infRes).toMatchObject({ ok: false, errorCode: 'VALIDATION_ERROR' });

    const badLatRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, { latitude: 95 }),
    );
    expect(badLatRes).toMatchObject({ ok: false, errorCode: 'VALIDATION_ERROR' });

    const badLngRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, { longitude: -181 }),
    );
    expect(badLngRes).toMatchObject({ ok: false, errorCode: 'VALIDATION_ERROR' });

    const malformedTsRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, { recordedAt: 'not-a-timestamp' }),
    );
    expect(malformedTsRes).toMatchObject({ ok: false, errorCode: 'VALIDATION_ERROR' });

    const futureSkewRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        recordedAt: new Date(nowMs + 45_000).toISOString(),
      }),
    );
    expect(futureSkewRes).toMatchObject({ ok: false, errorCode: 'VALIDATION_ERROR' });

    const staleRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        recordedAt: new Date(nowMs - 120_000).toISOString(),
      }),
    );
    expect(staleRes).toMatchObject({ ok: false, errorCode: 'STALE_OR_OUT_OF_ORDER' });

    const inaccurateRes = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, { accuracyMeters: 150 }),
    );
    expect(inaccurateRes).toMatchObject({ ok: false, errorCode: 'INACCURATE_GPS' });
  });

  it('rejects responder impersonation and citizen/officer roles with FORBIDDEN', async () => {
    const nowMs = Date.parse('2026-01-15T10:00:00.000Z');
    const env = makeEnv();
    const persistence = new InMemoryPersistenceAndGeoAdapter();
    persistence.responders.set('resp-alpha-1', makeResponderRecord());
    persistence.responders.set(
      'resp-beta-2',
      makeResponderRecord({ id: 'resp-beta-2', userId: 'user-resp-2' }),
    );
    const stateStore = new InMemoryOperationalStore({ now: () => nowMs });

    const engine = new GpsTrackingEngine({
      env,
      persistence,
      stateStore,
      now: () => new Date(nowMs),
    });

    const citizenRes = await engine.processLocationUpdate(
      { userId: 'cit-1', role: 'citizen', divisionId: 'div-similipal' },
      makeLocationInput(nowMs),
    );
    expect(citizenRes).toMatchObject({ ok: false, errorCode: 'FORBIDDEN' });

    const officerRes = await engine.processLocationUpdate(
      { userId: 'off-1', role: 'officer', divisionId: 'div-similipal' },
      makeLocationInput(nowMs),
    );
    expect(officerRes).toMatchObject({ ok: false, errorCode: 'FORBIDDEN' });

    const impersonateByResponderId = await engine.processLocationUpdate(
      makeResponderUser(),
      makeLocationInput(nowMs, { responderId: 'resp-beta-2' }),
    );
    expect(impersonateByResponderId).toMatchObject({ ok: false, errorCode: 'FORBIDDEN' });

    const divisionMismatch = await engine.processLocationUpdate(
      makeResponderUser({ divisionId: 'div-other' }),
      makeLocationInput(nowMs),
    );
    expect(divisionMismatch).toMatchObject({ ok: false, errorCode: 'FORBIDDEN' });
  });

  it('rejects missing trackingConsent or activeDuty === false with TRACKING_NOT_PERMITTED', async () => {
    const nowMs = Date.parse('2026-01-15T10:00:00.000Z');
    const env = makeEnv();
    const persistence = new InMemoryPersistenceAndGeoAdapter();
    persistence.responders.set(
      'resp-no-consent',
      makeResponderRecord({
        id: 'resp-no-consent',
        userId: 'user-no-consent',
        trackingConsent: false,
        activeDuty: true,
      }),
    );
    persistence.responders.set(
      'resp-off-duty',
      makeResponderRecord({
        id: 'resp-off-duty',
        userId: 'user-off-duty',
        trackingConsent: true,
        activeDuty: false,
      }),
    );
    const stateStore = new InMemoryOperationalStore({ now: () => nowMs });
    const engine = new GpsTrackingEngine({
      env,
      persistence,
      stateStore,
      now: () => new Date(nowMs),
    });

    const noConsentRes = await engine.processLocationUpdate(
      makeResponderUser({ userId: 'user-no-consent', responderId: 'resp-no-consent' }),
      makeLocationInput(nowMs),
    );
    expect(noConsentRes).toMatchObject({ ok: false, errorCode: 'TRACKING_NOT_PERMITTED' });

    const offDutyRes = await engine.processLocationUpdate(
      makeResponderUser({ userId: 'user-off-duty', responderId: 'resp-off-duty' }),
      makeLocationInput(nowMs),
    );
    expect(offDutyRes).toMatchObject({ ok: false, errorCode: 'TRACKING_NOT_PERMITTED' });
  });

  it('enforces rate limiting, event deduplication, and out-of-order recordedAt rejection', async () => {
    let nowMs = Date.parse('2026-01-15T10:00:00.000Z');
    const env = makeEnv({
      GPS_RATE_LIMIT_MAX_UPDATES: '3',
      GPS_RATE_LIMIT_WINDOW_MS: '10000',
    });
    const persistence = new InMemoryPersistenceAndGeoAdapter();
    persistence.responders.set('resp-alpha-1', makeResponderRecord());
    const stateStore = new InMemoryOperationalStore({ now: () => nowMs });

    const engine = new GpsTrackingEngine({
      env,
      persistence,
      stateStore,
      now: () => new Date(nowMs),
    });
    const user = makeResponderUser();

    // 1st valid event
    const first = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        eventId: 'event-id-0001',
        recordedAt: new Date(nowMs).toISOString(),
      }),
    );
    expect(first.ok).toBe(true);

    // Duplicate eventId -> deduplicated: true
    nowMs += 500;
    const dup = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        eventId: 'event-id-0001',
        recordedAt: new Date(nowMs).toISOString(),
      }),
    );
    expect(dup).toMatchObject({ ok: true, deduplicated: true, eventId: 'event-id-0001' });

    // Out-of-order recordedAt (older than 10:00:00.000Z) -> STALE_OR_OUT_OF_ORDER
    nowMs += 500;
    const outOfOrder = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        eventId: 'event-id-0002',
        recordedAt: new Date(Date.parse('2026-01-15T09:59:55.000Z')).toISOString(),
      }),
    );
    expect(outOfOrder).toMatchObject({ ok: false, errorCode: 'STALE_OR_OUT_OF_ORDER' });

    // 4th call within 10s window exceeds GPS_RATE_LIMIT_MAX_UPDATES=3 -> RATE_LIMITED
    nowMs += 500;
    const rateLimited = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        eventId: 'event-id-0003',
        recordedAt: new Date(nowMs).toISOString(),
      }),
    );
    expect(rateLimited).toMatchObject({
      ok: false,
      errorCode: 'RATE_LIMITED',
      retryable: true,
    });
  });

  it('throttles DB persistence and broadcasts while always updating Redis latest GPS', async () => {
    let nowMs = Date.parse('2026-01-15T10:00:00.000Z');
    const env = makeEnv({
      GPS_MIN_PERSIST_INTERVAL_MS: '5000',
      GPS_MIN_PERSIST_DISTANCE_METERS: '50',
      GPS_MIN_BROADCAST_INTERVAL_MS: '2000',
      GPS_MIN_GEOFENCE_CHECK_DISTANCE_METERS: '50',
    });
    const persistence = new InMemoryPersistenceAndGeoAdapter();
    persistence.responders.set('resp-alpha-1', makeResponderRecord());
    const stateStore = new InMemoryOperationalStore({ now: () => nowMs });

    const broadcastSpy = vi.fn();
    const geofenceSpy = vi.fn();

    const engine = new GpsTrackingEngine({
      env,
      persistence,
      stateStore,
      now: () => new Date(nowMs),
      onLocationBroadcast: broadcastSpy,
      onGeofenceCheck: geofenceSpy,
    });
    const user = makeResponderUser();

    // Update 1: initial -> persists, broadcasts, checks geofence
    const res1 = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        eventId: 'gps-throttle-1',
        latitude: 21.9681,
        longitude: 86.0825,
      }),
    );
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.data?.persisted).toBe(true);
      expect(res1.data?.broadcasted).toBe(true);
      expect(res1.data?.geofenceChecked).toBe(true);
    }

    // Update 2: +1s, ~2m movement -> throttled for persist, broadcast, and geofence, but Redis updated!
    nowMs += 1000;
    const res2 = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        eventId: 'gps-throttle-2',
        latitude: 21.96812,
        longitude: 86.08252,
      }),
    );
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.data?.persisted).toBe(false);
      expect(res2.data?.broadcasted).toBe(false);
      expect(res2.data?.geofenceChecked).toBe(false);
    }
    expect(persistence.locationHistory).toHaveLength(1);
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
    expect(geofenceSpy).toHaveBeenCalledTimes(1);

    const latestAfter2 = await stateStore.getLatestLocation('resp-alpha-1');
    expect(latestAfter2?.latitude).toBe(21.96812);
    expect(latestAfter2?.longitude).toBe(86.08252);

    // Update 3: +2s (3s total since start >= 2000ms broadcast interval, < 5000ms persist interval)
    nowMs += 2000;
    const res3 = await engine.processLocationUpdate(
      user,
      makeLocationInput(nowMs, {
        eventId: 'gps-throttle-3',
        latitude: 21.96813,
        longitude: 86.08253,
      }),
    );
    expect(res3.ok).toBe(true);
    if (res3.ok) {
      expect(res3.data?.persisted).toBe(false);
      expect(res3.data?.broadcasted).toBe(true);
    }
    expect(persistence.locationHistory).toHaveLength(1);
    expect(broadcastSpy).toHaveBeenCalledTimes(2);
  });

  it('detects stale locations from GPS cache and online presence, and runs stale sweep cycles', async () => {
    let nowMs = Date.parse('2026-01-15T10:00:00.000Z');
    const env = makeEnv({
      GPS_STALE_THRESHOLD_SECONDS: '90',
      GPS_REDIS_TTL_SECONDS: '600',
      GPS_PRESENCE_TTL_SECONDS: '600',
    });
    const persistence = new InMemoryPersistenceAndGeoAdapter();
    const stateStore = new InMemoryOperationalStore({ env, now: () => nowMs });

    await stateStore.setLatestLocation({
      responderId: 'resp-stale-gps',
      divisionId: 'div-similipal',
      latitude: 21.96,
      longitude: 86.08,
      accuracyMeters: 10,
      recordedAt: new Date(nowMs - 150_000).toISOString(),
      receivedAt: new Date(nowMs - 150_000).toISOString(),
      trackingStatus: 'active',
    });

    await stateStore.setLatestLocation({
      responderId: 'resp-fresh-gps',
      divisionId: 'div-similipal',
      latitude: 21.97,
      longitude: 86.09,
      accuracyMeters: 10,
      recordedAt: new Date(nowMs - 20_000).toISOString(),
      receivedAt: new Date(nowMs - 20_000).toISOString(),
      trackingStatus: 'active',
    });

    // Online responder with no cached GPS whose presence is older than 90s
    await stateStore.markSocketConnected({
      responderId: 'resp-stale-presence',
      userId: 'u-3',
      divisionId: 'div-similipal',
      socketId: 'sock-3',
      status: 'available',
    });

    // Advance time 100s -> resp-stale-presence becomes 100s old; resp-stale-gps is 250s old; resp-fresh-gps is 120s old
    // Wait: let's keep resp-fresh-gps fresh by updating it after advancing!
    nowMs += 100_000;
    await stateStore.setLatestLocation({
      responderId: 'resp-fresh-gps',
      divisionId: 'div-similipal',
      latitude: 21.97,
      longitude: 86.09,
      accuracyMeters: 10,
      recordedAt: new Date(nowMs - 10_000).toISOString(),
      receivedAt: new Date(nowMs - 10_000).toISOString(),
      trackingStatus: 'active',
    });

    const engine = new GpsTrackingEngine({
      env,
      persistence,
      stateStore,
      now: () => new Date(nowMs),
    });

    const staleInSimilipal = await engine.detectStaleLocations('div-similipal');
    expect(staleInSimilipal.map((s) => s.responderId)).toEqual([
      'resp-stale-gps',
      'resp-stale-presence',
    ]);
    expect(staleInSimilipal[0].ageSeconds).toBe(250);
    expect(staleInSimilipal[1].ageSeconds).toBe(100);

    const onStaleDetected = vi.fn();
    const sweepResults = await engine.runStaleSweepCycle({
      divisionIds: async () => ['div-similipal', 'div-empty'],
      onStaleDetected,
    });

    expect(sweepResults.get('div-similipal')?.length).toBe(2);
    expect(sweepResults.get('div-empty')).toEqual([]);
    expect(onStaleDetected).toHaveBeenCalledTimes(1);
    expect(onStaleDetected).toHaveBeenCalledWith('div-similipal', staleInSimilipal);
  });
});
