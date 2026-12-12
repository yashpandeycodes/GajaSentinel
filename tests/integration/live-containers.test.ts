import crypto from 'node:crypto';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { afterAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env';
import { createLogger } from '../../src/config/logger';
import type {
  AckResponse,
  GeofenceTransitionPayload,
  ResponderLocationBroadcastPayload,
} from '../../src/contracts/events.contract';
import { createMember3Runtime, type Member3Runtime } from '../../src/server';

const RUN_LIVE = process.env.LIVE_DOCKER_TESTS === 'true';

function makeDevToken(user: {
  userId: string;
  role: 'citizen' | 'officer' | 'responder' | 'admin';
  divisionId: string;
  responderId?: string;
}): string {
  return `dev:${Buffer.from(JSON.stringify(user), 'utf8').toString('base64url')}`;
}

function connectClient(baseUrl: string, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createSocketClient(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      auth: { token },
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connect timeout'));
    }, 5000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(err);
    });
  });
}

function emitWithAck<T = unknown>(socket: Socket, event: string, payload: unknown): Promise<AckResponse<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Ack timeout for ${event}`)), 5000);
    socket.emit(event, payload, (res: AckResponse<T>) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

function waitForEvent<T>(socket: Socket, eventName: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timeout waiting for ${eventName}`));
    }, timeoutMs);
    const handler = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(eventName, handler);
  });
}

describe.skipIf(!RUN_LIVE)('Live Docker Containers (Redis 7 + PostGIS 16)', () => {
  const testSuffix = crypto.randomUUID().slice(0, 8);
  const divisionId = `div-live-${testSuffix}`;
  const villageId = `vil-live-${testSuffix}`;
  const responderId = `resp-live-${testSuffix}`;
  const responderUserId = `user-resp-live-${testSuffix}`;
  const incidentId = `inc-live-${testSuffix}`;
  const geofenceId = `gf-live-${testSuffix}`;

  let runtime: Member3Runtime | undefined;
  const sockets: Socket[] = [];

  afterAll(async () => {
    for (const s of sockets) {
      if (s.connected) s.disconnect();
    }
    if (runtime?.pgManager) {
      await runtime.pgManager.query('DELETE FROM geofence_events WHERE geofence_id = $1', [geofenceId]);
      await runtime.pgManager.query('DELETE FROM geofences WHERE id = $1', [geofenceId]);
      await runtime.pgManager.query('DELETE FROM responder_location_history WHERE responder_id = $1', [responderId]);
      await runtime.pgManager.query('DELETE FROM incidents WHERE id = $1', [incidentId]);
      await runtime.pgManager.query('DELETE FROM responders WHERE id = $1', [responderId]);
      await runtime.pgManager.query('DELETE FROM villages WHERE id = $1', [villageId]);
      await runtime.pgManager.query('DELETE FROM divisions WHERE id = $1', [divisionId]);
    }
    if (runtime?.redisManager?.isReady()) {
      const client = runtime.redisManager.getCommandClient();
      const keys = await client.keys(`gs-live-${testSuffix}:*`);
      if (keys.length > 0) await client.del(...keys);
    }
    if (runtime) {
      await runtime.shutdown();
    }
  });

  it('connects to live Redis + PostGIS, executes spatial queries, geofencing, GPS persistence, and Socket.IO broadcasts', async () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      AUTH_PROVIDER_MODE: 'mock',
      DATABASE_URL:
        process.env.LIVE_DOCKER_DATABASE_URL ??
        'postgresql://gajasentinel:gajasentinel_dev_only@localhost:5432/gajasentinel',
      REDIS_URL: process.env.LIVE_DOCKER_REDIS_URL ?? 'redis://localhost:6379',
      REDIS_KEY_PREFIX: `gs-live-${testSuffix}`,
      REDIS_ENABLE_ADAPTER: 'true',
      GPS_MIN_BROADCAST_INTERVAL_MS: '0',
      GPS_MIN_PERSIST_INTERVAL_MS: '0',
      GPS_MIN_PERSIST_DISTANCE_METERS: '0',
      GPS_MIN_GEOFENCE_CHECK_DISTANCE_METERS: '0',
    });

    runtime = await createMember3Runtime({
      env,
      logger: createLogger('silent'),
      disableExternalConnections: false,
      useInMemoryPersistence: false,
    });

    const { port } = await runtime.start(0, '127.0.0.1');
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Verify /ready reports live Redis & PostGIS healthy
    const readyRes = await fetch(`${baseUrl}/ready`);
    expect(readyRes.status).toBe(200);
    const readyBody = (await readyRes.json()) as {
      status: string;
      redis: { connected: boolean; degraded: boolean };
      postgres: { connected: boolean; postgisAvailable: boolean; postgisVersion?: string };
    };
    expect(readyBody.status).toBe('ready');
    expect(readyBody.redis.connected).toBe(true);
    expect(readyBody.redis.degraded).toBe(false);
    expect(readyBody.postgres.connected).toBe(true);
    expect(readyBody.postgres.postgisAvailable).toBe(true);

    // 2. Seed division, village, responder, incident, and polygon geofence in real PostGIS
    await runtime.pgManager!.query(
      'INSERT INTO divisions (id, name, district) VALUES ($1, $2, $3)',
      [divisionId, 'Live Test Division', 'Mayurbhanj'],
    );
    await runtime.pgManager!.query(
      'INSERT INTO villages (id, name, division_id, population, center) VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography)',
      [villageId, 'Live Test Village', divisionId, 1200, 86.0825, 21.9681],
    );
    await runtime.pgManager!.query(
      `INSERT INTO responders (id, user_id, team_name, division_id, status, tracking_consent, active_duty, capabilities, active_assignment_count, max_workload)
       VALUES ($1, $2, $3, $4, 'available', TRUE, TRUE, '["crowd_control"]'::jsonb, 0, 2)`,
      [responderId, responderUserId, 'Live Alpha Team', divisionId],
    );
    await runtime.pgManager!.query(
      `INSERT INTO incidents (id, division_id, status, verification_status, severity, location)
       VALUES ($1, $2, 'verified', 'verified', 'high', ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography)`,
      [incidentId, divisionId, 86.083, 21.97],
    );

    await runtime.geofenceEngine.upsertGeofence({
      id: geofenceId,
      name: 'Live Similipal Polygon Zone',
      divisionId,
      zoneType: 'village_buffer',
      fenceKind: 'polygon',
      polygonRing: [
        [86.075, 21.962],
        [86.09, 21.962],
        [86.09, 21.975],
        [86.075, 21.975],
        [86.075, 21.962],
      ],
      isActive: true,
    });

    // 3. Connect officer & responder over Socket.IO (using Redis adapter)
    const officerSocket = await connectClient(
      baseUrl,
      makeDevToken({ userId: `off-${testSuffix}`, role: 'officer', divisionId }),
    );
    const responderSocket = await connectClient(
      baseUrl,
      makeDevToken({ userId: responderUserId, role: 'responder', divisionId, responderId }),
    );
    sockets.push(officerSocket, responderSocket);

    const gpsPromise = waitForEvent<ResponderLocationBroadcastPayload>(
      officerSocket,
      'responder:location:broadcast',
    );
    const geofencePromise = waitForEvent<GeofenceTransitionPayload>(
      officerSocket,
      'geofence:transition',
    );

    const nowIso = new Date().toISOString();
    const gpsEventId = crypto.randomUUID();
    const ack = await emitWithAck(responderSocket, 'responder:location:update', {
      eventId: gpsEventId,
      timestamp: nowIso,
      responderId,
      latitude: 21.9682,
      longitude: 86.0826,
      accuracyMeters: 10,
      recordedAt: nowIso,
      trackingStatus: 'active',
    });
    expect(ack.ok).toBe(true);

    const [gpsBroadcast, geofenceTransition] = await Promise.all([gpsPromise, geofencePromise]);
    expect(gpsBroadcast.responderId).toBe(responderId);
    expect(geofenceTransition.geofenceId).toBe(geofenceId);
    expect(geofenceTransition.transition).toBe('enter');
    expect(geofenceTransition.advisoryOnly).toBe(true);

    // 4. Verify real Redis cache & real Postgres persistence rows
    const cachedGps = await runtime.stateStore.getLatestLocation(responderId);
    expect(cachedGps?.latitude).toBeCloseTo(21.9682, 4);

    const histRows = await runtime.pgManager!.query<{ event_id: string }>(
      'SELECT event_id FROM responder_location_history WHERE responder_id = $1',
      [responderId],
    );
    expect(histRows.rows.some((r) => r.event_id === gpsEventId)).toBe(true);

    const gfRows = await runtime.pgManager!.query<{ transition: string }>(
      'SELECT transition FROM geofence_events WHERE geofence_id = $1 AND entity_id = $2',
      [geofenceId, responderId],
    );
    expect(gfRows.rows).toHaveLength(1);
    expect(gfRows.rows[0].transition).toBe('enter');

    // 5. Verify live PostGIS nearby villages & AI candidate recommendations
    const villages = await runtime.aiSpatialService.getNearbyVillages({
      point: { latitude: 21.97, longitude: 86.083 },
      radiusMeters: 2000,
      divisionId,
    });
    expect(villages.some((v) => v.id === villageId)).toBe(true);

    const candidates = await runtime.aiSpatialService.recommendPatrolCandidates({ incidentId });
    expect(candidates).toHaveLength(1);
    expect(candidates[0].responderId).toBe(responderId);
    expect(candidates[0].eligible).toBe(true);
    expect(candidates[0].isStraightLineApprox).toBe(true);

    // 6. Verify remaining live PostGIS queries: ST_Distance, ST_Covers, nearby responders, clustering & exit geofence
    const dist = await runtime.geospatialRepo.calculateDistanceMeters(
      { latitude: 21.9681, longitude: 86.0825 },
      { latitude: 21.97, longitude: 86.083 },
    );
    expect(dist).toBeGreaterThan(100);
    expect(dist).toBeLessThan(500);

    const nearbyResponders = await runtime.geospatialRepo.findNearbyResponders({
      point: { latitude: 21.97, longitude: 86.083 },
      radiusMeters: 2000,
      divisionId,
      onlyAvailable: true,
    });
    expect(nearbyResponders.some((r) => r.id === responderId)).toBe(true);

    const insidePoly = await runtime.geospatialRepo.isPointInPolygon(
      { latitude: 21.9682, longitude: 86.0826 },
      [
        [86.075, 21.962],
        [86.09, 21.962],
        [86.09, 21.975],
        [86.075, 21.975],
        [86.075, 21.962],
      ],
    );
    expect(insidePoly).toBe(true);

    const secondIncId = `inc-live-2-${testSuffix}`;
    await runtime.pgManager!.query(
      `INSERT INTO incidents (id, division_id, status, verification_status, severity, location)
       VALUES ($1, $2, 'reported', 'unverified', 'medium', ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography)`,
      [secondIncId, divisionId, 86.0835, 21.9705],
    );
    try {
      const clusterResult = await runtime.clusteringService.evaluateCluster({
        divisionId,
        point: { latitude: 21.97, longitude: 86.083 },
      });
      expect(clusterResult).not.toBeNull();
      expect(clusterResult?.cluster.incidentCount).toBe(2);
      expect(clusterResult?.cluster.status).toBe('corroborated');
    } finally {
      await runtime.pgManager!.query('DELETE FROM incidents WHERE id = $1', [secondIncId]);
    }

    // Move responder outside polygon -> verify geofence exit transition
    const exitPromise = waitForEvent<GeofenceTransitionPayload>(officerSocket, 'geofence:transition');
    const exitTime = new Date(Date.now() + 5000).toISOString();
    const exitAck = await emitWithAck(responderSocket, 'responder:location:update', {
      eventId: crypto.randomUUID(),
      timestamp: exitTime,
      responderId,
      latitude: 22.01,
      longitude: 86.12,
      accuracyMeters: 10,
      recordedAt: exitTime,
      trackingStatus: 'active',
    });
    expect(exitAck.ok).toBe(true);
    const exitTransition = await exitPromise;
    expect(exitTransition.transition).toBe('exit');
    expect(exitTransition.geofenceId).toBe(geofenceId);

    // 7. Verify cross-instance @socket.io/redis-adapter pub/sub fanout
    const runtime2 = await createMember3Runtime({
      env,
      logger: createLogger('silent'),
      disableExternalConnections: false,
      useInMemoryPersistence: false,
    });
    try {
      const { port: port2 } = await runtime2.start(0, '127.0.0.1');
      const officerOnNode2 = await connectClient(
        `http://127.0.0.1:${port2}`,
        makeDevToken({ userId: `off2-${testSuffix}`, role: 'officer', divisionId }),
      );
      sockets.push(officerOnNode2);

      // Give Redis adapter a brief moment to register subscription for the room on node 2
      await new Promise((r) => setTimeout(r, 150));

      const crossNodePromise = waitForEvent<{ incidentId: string }>(
        officerOnNode2,
        'incident:verified',
      );

      const fanoutIncId = `inc-fanout-${testSuffix}`;
      await runtime.socketServer.broadcaster.broadcastSightingOrIncident('incident:verified', {
        eventId: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        incidentId: fanoutIncId,
        divisionId,
        status: 'verified',
        verificationStatus: 'verified',
        severity: 'high',
        location: { latitude: 21.97, longitude: 86.083, isApproximate: false },
      });

      const receivedOnNode2 = await crossNodePromise;
      expect(receivedOnNode2.incidentId).toBe(fanoutIncId);
    } finally {
      await runtime2.shutdown();
    }
  });
});
