import crypto from 'node:crypto';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { InMemoryPersistenceAndGeoAdapter } from '../../src/adapters/mock/in-memory-adapters';
import { loadEnv } from '../../src/config/env';
import { createLogger } from '../../src/config/logger';
import type {
  AckResponse,
  AiPlanEventPayload,
  GeofenceTransitionPayload,
  IncidentEventPayload,
  ResponderLocationBroadcastPayload,
  RouteObstructionBroadcastPayload,
} from '../../src/contracts/events.contract';
import type { BufferedDomainEvent } from '../../src/contracts/redis.contract';
import { createMember3Runtime, type Member3Runtime } from '../../src/server';

function makeDevToken(user: {
  userId: string;
  role: 'citizen' | 'officer' | 'responder' | 'admin';
  divisionId: string;
  responderId?: string;
}): string {
  return `dev:${Buffer.from(JSON.stringify(user), 'utf8').toString('base64url')}`;
}

function connectClient(baseUrl: string, token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createSocketClient(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      ...(token ? { auth: { token } } : {}),
    });

    const timeout = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Timed out waiting for socket connection'));
    }, 5000);

    socket.once('connect', () => {
      clearTimeout(timeout);
      resolve(socket);
    });

    socket.once('connect_error', (err) => {
      clearTimeout(timeout);
      socket.disconnect();
      reject(err);
    });
  });
}

function emitWithAck<T = unknown>(socket: Socket, event: string, payload: unknown): Promise<AckResponse<T>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Ack timeout for ${event}`)), 5000);
    socket.emit(event, payload, (response: AckResponse<T>) => {
      clearTimeout(timeout);
      resolve(response);
    });
  });
}

function waitForEvent<T>(socket: Socket, eventName: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);

    const handler = (payload: T) => {
      clearTimeout(timeout);
      resolve(payload);
    };

    socket.once(eventName, handler);
  });
}

describe('Member 3 Real-Time & Geospatial Integration', () => {
  const runtimes: Member3Runtime[] = [];
  const sockets: Socket[] = [];

  afterEach(async () => {
    for (const s of sockets.splice(0)) {
      if (s.connected) s.disconnect();
    }
    for (const rt of runtimes.splice(0)) {
      await rt.shutdown();
    }
  });

  async function bootTestRuntime() {
    const adapter = new InMemoryPersistenceAndGeoAdapter();

    // Seed Odisha division data
    adapter.divisions.set('div-similipal', { id: 'div-similipal', name: 'Similipal' });
    adapter.divisions.set('div-dhenkanal', { id: 'div-dhenkanal', name: 'Dhenkanal' });

    adapter.villages.set('vil-jashipur', {
      id: 'vil-jashipur',
      name: 'Jashipur Fringe Hamlet',
      divisionId: 'div-similipal',
      population: 1850,
      center: { latitude: 21.9681, longitude: 86.0825 },
    });

    adapter.responders.set('resp-alpha-1', {
      id: 'resp-alpha-1',
      userId: 'user-resp-1',
      teamName: 'Similipal Rapid Alpha',
      divisionId: 'div-similipal',
      status: 'available',
      trackingConsent: true,
      activeDuty: true,
      capabilities: ['tranquilizer_kit', 'crowd_control'],
      activeAssignmentCount: 0,
      maxWorkload: 2,
      location: { latitude: 21.965, longitude: 86.08 },
    });

    adapter.responders.set('resp-bravo-2', {
      id: 'resp-bravo-2',
      userId: 'user-resp-2',
      teamName: 'Karanjia Patrol Bravo',
      divisionId: 'div-similipal',
      status: 'available',
      trackingConsent: true,
      activeDuty: true,
      capabilities: ['crowd_control'],
      activeAssignmentCount: 0,
      maxWorkload: 2,
      location: { latitude: 21.98, longitude: 86.095 },
    });

    adapter.incidents.set('inc-sim-1', {
      id: 'inc-sim-1',
      divisionId: 'div-similipal',
      status: 'verified',
      verificationStatus: 'verified',
      severity: 'high',
      location: { latitude: 21.97, longitude: 86.083 },
      reportedAt: new Date(Date.now() - 120_000).toISOString(),
    });

    await adapter.upsertGeofence({
      id: 'gf-jashipur-buffer',
      name: 'Jashipur Buffer',
      divisionId: 'div-similipal',
      zoneType: 'village_buffer',
      fenceKind: 'circle',
      center: { latitude: 21.9681, longitude: 86.0825 },
      radiusMeters: 1500,
      isActive: true,
    });

    const env = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      AUTH_PROVIDER_MODE: 'mock',
      GPS_MIN_BROADCAST_INTERVAL_MS: '0',
      GPS_MIN_PERSIST_INTERVAL_MS: '0',
      GPS_MIN_PERSIST_DISTANCE_METERS: '0',
      GPS_MIN_GEOFENCE_CHECK_DISTANCE_METERS: '0',
      GPS_RATE_LIMIT_MAX_UPDATES: '50',
    });

    const runtime = await createMember3Runtime({
      env,
      logger: createLogger('silent'),
      persistence: adapter,
      geospatialRepo: adapter,
      disableExternalConnections: true,
    });

    const { port } = await runtime.start(0, '127.0.0.1');
    const baseUrl = `http://127.0.0.1:${port}`;
    runtimes.push(runtime);

    return { runtime, adapter, baseUrl };
  }

  it('rejects unauthenticated socket handshakes and connects authenticated multi-role clients', async () => {
    const { baseUrl } = await bootTestRuntime();

    await expect(connectClient(baseUrl)).rejects.toThrow();
    await expect(connectClient(baseUrl, 'invalid-token')).rejects.toThrow();

    const officerSocket = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-1', role: 'officer', divisionId: 'div-similipal' }),
    );
    const citizenSocket = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-cit-1', role: 'citizen', divisionId: 'div-similipal' }),
    );
    sockets.push(officerSocket, citizenSocket);

    expect(officerSocket.connected).toBe(true);
    expect(citizenSocket.connected).toBe(true);
  });

  it('enforces strict room isolation, anti-impersonation, and citizen location privacy', async () => {
    const { runtime, baseUrl } = await bootTestRuntime();

    const officerDiv1 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-1', role: 'officer', divisionId: 'div-similipal' }),
    );
    const officerDiv2 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-2', role: 'officer', divisionId: 'div-dhenkanal' }),
    );
    const citizenDiv1 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-cit-1', role: 'citizen', divisionId: 'div-similipal' }),
    );
    const responder1 = await connectClient(
      baseUrl,
      makeDevToken({
        userId: 'user-resp-1',
        role: 'responder',
        divisionId: 'div-similipal',
        responderId: 'resp-alpha-1',
      }),
    );
    sockets.push(officerDiv1, officerDiv2, citizenDiv1, responder1);

    // Citizen cannot join private division room or responder telemetry room
    const citJoinPrivDiv = await emitWithAck(citizenDiv1, 'room:subscribe', {
      roomKind: 'division',
      targetId: 'div-similipal',
    });
    expect(citJoinPrivDiv.ok).toBe(false);
    if (!citJoinPrivDiv.ok) expect(citJoinPrivDiv.errorCode).toBe('FORBIDDEN');

    const citJoinResponder = await emitWithAck(citizenDiv1, 'room:subscribe', {
      roomKind: 'responder',
      targetId: 'resp-alpha-1',
    });
    expect(citJoinResponder.ok).toBe(false);
    if (!citJoinResponder.ok) expect(citJoinResponder.errorCode).toBe('FORBIDDEN');

    // Cross-division officer cannot access div-similipal rooms
    const crossDivJoin = await emitWithAck(officerDiv2, 'room:subscribe', {
      roomKind: 'division',
      targetId: 'div-similipal',
    });
    expect(crossDivJoin.ok).toBe(false);
    if (!crossDivJoin.ok) expect(crossDivJoin.errorCode).toBe('FORBIDDEN');

    // Responder 1 cannot impersonate Responder 2
    const impersonateAck = await emitWithAck(responder1, 'responder:location:update', {
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      responderId: 'resp-bravo-2',
      latitude: 21.968,
      longitude: 86.082,
      accuracyMeters: 10,
      recordedAt: new Date().toISOString(),
      trackingStatus: 'active',
    });
    expect(impersonateAck.ok).toBe(false);
    if (!impersonateAck.ok) expect(impersonateAck.errorCode).toBe('FORBIDDEN');

    // Citizens receive fuzzed incident coordinates while officers receive exact coordinates
    const officerIncidentPromise = waitForEvent<IncidentEventPayload>(officerDiv1, 'incident:created');
    const citizenIncidentPromise = waitForEvent<IncidentEventPayload>(citizenDiv1, 'incident:created');

    await runtime.socketServer.broadcaster.broadcastSightingOrIncident('incident:created', {
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      incidentId: 'inc-sim-1',
      divisionId: 'div-similipal',
      status: 'verified',
      verificationStatus: 'verified',
      severity: 'high',
      location: { latitude: 21.97123, longitude: 86.08345, isApproximate: false },
    });

    const [officerInc, citizenInc] = await Promise.all([officerIncidentPromise, citizenIncidentPromise]);
    expect(officerInc.location.isApproximate).toBe(false);
    expect(officerInc.location.latitude).toBeCloseTo(21.97123, 5);
    expect(citizenInc.location.isApproximate).toBe(true);
    expect(citizenInc.location.latitude).not.toBe(21.97123);
  });

  it('delivers responder GPS to authorized officers, prevents citizen GPS leaks, triggers deduplicated geofences, and handles duplicate eventIds', async () => {
    const { baseUrl } = await bootTestRuntime();

    const officerDiv1 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-1', role: 'officer', divisionId: 'div-similipal' }),
    );
    const officerDiv2 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-2', role: 'officer', divisionId: 'div-dhenkanal' }),
    );
    const citizenDiv1 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-cit-1', role: 'citizen', divisionId: 'div-similipal' }),
    );
    const responder1 = await connectClient(
      baseUrl,
      makeDevToken({
        userId: 'user-resp-1',
        role: 'responder',
        divisionId: 'div-similipal',
        responderId: 'resp-alpha-1',
      }),
    );
    sockets.push(officerDiv1, officerDiv2, citizenDiv1, responder1);

    let citizenReceivedGps = false;
    let div2ReceivedGps = false;
    citizenDiv1.on('responder:location:broadcast', () => {
      citizenReceivedGps = true;
    });
    officerDiv2.on('responder:location:broadcast', () => {
      div2ReceivedGps = true;
    });

    const gpsPromise = waitForEvent<ResponderLocationBroadcastPayload>(
      officerDiv1,
      'responder:location:broadcast',
    );
    const geofencePromise = waitForEvent<GeofenceTransitionPayload>(
      officerDiv1,
      'geofence:transition',
    );

    const eventId = crypto.randomUUID();
    const recordedAt = new Date().toISOString();

    const gpsAck = await emitWithAck(responder1, 'responder:location:update', {
      eventId,
      timestamp: recordedAt,
      responderId: 'resp-alpha-1',
      latitude: 21.9682,
      longitude: 86.0826,
      accuracyMeters: 12,
      recordedAt,
      trackingStatus: 'active',
    });

    expect(gpsAck.ok).toBe(true);

    const [gpsBroadcast, geofenceEvent] = await Promise.all([gpsPromise, geofencePromise]);
    expect(gpsBroadcast.responderId).toBe('resp-alpha-1');
    expect(gpsBroadcast.latitude).toBeCloseTo(21.9682, 4);
    expect(geofenceEvent.transition).toBe('enter');
    expect(geofenceEvent.advisoryOnly).toBe(true);

    // Duplicate eventId returns deduplicated ack
    const duplicateAck = await emitWithAck(responder1, 'responder:location:update', {
      eventId,
      timestamp: recordedAt,
      responderId: 'resp-alpha-1',
      latitude: 21.9682,
      longitude: 86.0826,
      accuracyMeters: 12,
      recordedAt,
      trackingStatus: 'active',
    });
    expect(duplicateAck.ok).toBe(true);
    if (duplicateAck.ok) expect(duplicateAck.deduplicated).toBe(true);

    // Second GPS update still inside same geofence should NOT emit duplicate enter
    let extraGeofenceCount = 0;
    officerDiv1.on('geofence:transition', () => {
      extraGeofenceCount += 1;
    });

    const secondTime = new Date(Date.now() + 3000).toISOString();
    const secondAck = await emitWithAck(responder1, 'responder:location:update', {
      eventId: crypto.randomUUID(),
      timestamp: secondTime,
      responderId: 'resp-alpha-1',
      latitude: 21.9683,
      longitude: 86.0827,
      accuracyMeters: 10,
      recordedAt: secondTime,
      trackingStatus: 'active',
    });
    expect(secondAck.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 100));

    expect(extraGeofenceCount).toBe(0);
    expect(citizenReceivedGps).toBe(false);
    expect(div2ReceivedGps).toBe(false);
  });

  it('processes road obstruction reports, triggers patrol reassessment, and supports missed-event recovery', async () => {
    const { runtime, baseUrl } = await bootTestRuntime();

    const officerDiv1 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-1', role: 'officer', divisionId: 'div-similipal' }),
    );
    const responder1 = await connectClient(
      baseUrl,
      makeDevToken({
        userId: 'user-resp-1',
        role: 'responder',
        divisionId: 'div-similipal',
        responderId: 'resp-alpha-1',
      }),
    );
    const citizenDiv1 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-cit-1', role: 'citizen', divisionId: 'div-similipal' }),
    );
    sockets.push(officerDiv1, responder1, citizenDiv1);

    const obstructionPromise = waitForEvent<RouteObstructionBroadcastPayload>(
      officerDiv1,
      'route:obstruction:broadcast',
    );
    const planRevisedPromise = waitForEvent<AiPlanEventPayload>(officerDiv1, 'ai:plan:revised');

    const ack = await emitWithAck(responder1, 'route:obstruction:reported', {
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      incidentId: 'inc-sim-1',
      latitude: 21.9675,
      longitude: 86.0815,
      radiusMeters: 300,
      severity: 'blocking',
      description: 'Fallen sal tree blocking forest track',
    });
    expect(ack.ok).toBe(true);

    const [obstructionBroadcast, revisedPlan] = await Promise.all([
      obstructionPromise,
      planRevisedPromise,
    ]);
    expect(obstructionBroadcast.severity).toBe('blocking');
    expect(revisedPlan.requiresOfficerApproval).toBe(true);
    expect(revisedPlan.incidentId).toBe('inc-sim-1');
    expect(revisedPlan.recommendedCandidates.length).toBeGreaterThan(0);

    // Disconnect officer, emit verified incident while disconnected, then reconnect and recover
    officerDiv1.disconnect();
    await new Promise((r) => setTimeout(r, 50));

    const missedEventId = crypto.randomUUID();
    await runtime.socketServer.broadcaster.broadcastSightingOrIncident('incident:verified', {
      eventId: missedEventId,
      timestamp: new Date().toISOString(),
      incidentId: 'inc-sim-1',
      divisionId: 'div-similipal',
      status: 'verified',
      verificationStatus: 'verified',
      severity: 'critical',
      location: { latitude: 21.97, longitude: 86.083, isApproximate: false },
    });

    const reconnectedOfficer = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-1', role: 'officer', divisionId: 'div-similipal' }),
    );
    sockets.push(reconnectedOfficer);

    const recoverAck = await emitWithAck<{ room: string; events: BufferedDomainEvent[] }>(
      reconnectedOfficer,
      'events:recover',
      { room: 'division:div-similipal' },
    );
    expect(recoverAck.ok).toBe(true);
    if (recoverAck.ok && recoverAck.data) {
      expect(recoverAck.data.events.some((e) => e.eventId === missedEventId)).toBe(true);
    }

    // Citizen cannot recover private division room
    const citizenRecoverAck = await emitWithAck(citizenDiv1, 'events:recover', {
      room: 'division:div-similipal',
    });
    expect(citizenRecoverAck.ok).toBe(false);
    if (!citizenRecoverAck.ok) expect(citizenRecoverAck.errorCode).toBe('FORBIDDEN');

    // HTTP /health, /ready, and role-aware /api/v1/geo/snapshot
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);

    const citSnapRes = await fetch(`${baseUrl}/api/v1/geo/snapshot?divisionId=div-similipal`, {
      headers: {
        authorization: `Bearer ${makeDevToken({
          userId: 'user-cit-1',
          role: 'citizen',
          divisionId: 'div-similipal',
        })}`,
      },
    });
    expect(citSnapRes.status).toBe(200);
    const citSnap = (await citSnapRes.json()) as {
      includeSensitiveLocations: boolean;
      responders: unknown[];
    };
    expect(citSnap.includeSensitiveLocations).toBe(false);
    expect(citSnap.responders).toHaveLength(0);
  });

  it('handles concurrent multi-responder GPS updates and assignment rejection reassessment cleanly', async () => {
    const { baseUrl } = await bootTestRuntime();

    const officerDiv1 = await connectClient(
      baseUrl,
      makeDevToken({ userId: 'user-off-1', role: 'officer', divisionId: 'div-similipal' }),
    );
    const responder1 = await connectClient(
      baseUrl,
      makeDevToken({
        userId: 'user-resp-1',
        role: 'responder',
        divisionId: 'div-similipal',
        responderId: 'resp-alpha-1',
      }),
    );
    const responder2 = await connectClient(
      baseUrl,
      makeDevToken({
        userId: 'user-resp-2',
        role: 'responder',
        divisionId: 'div-similipal',
        responderId: 'resp-bravo-2',
      }),
    );
    sockets.push(officerDiv1, responder1, responder2);

    const receivedResponders = new Set<string>();
    officerDiv1.on('responder:location:broadcast', (msg: ResponderLocationBroadcastPayload) => {
      receivedResponders.add(msg.responderId);
    });

    const t1 = new Date().toISOString();
    const [ack1, ack2] = await Promise.all([
      emitWithAck(responder1, 'responder:location:update', {
        eventId: crypto.randomUUID(),
        timestamp: t1,
        responderId: 'resp-alpha-1',
        latitude: 21.966,
        longitude: 86.081,
        accuracyMeters: 8,
        recordedAt: t1,
        trackingStatus: 'active',
      }),
      emitWithAck(responder2, 'responder:location:update', {
        eventId: crypto.randomUUID(),
        timestamp: t1,
        responderId: 'resp-bravo-2',
        latitude: 21.979,
        longitude: 86.094,
        accuracyMeters: 9,
        recordedAt: t1,
        trackingStatus: 'active',
      }),
    ]);

    expect(ack1.ok).toBe(true);
    expect(ack2.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 80));
    expect(receivedResponders.has('resp-alpha-1')).toBe(true);
    expect(receivedResponders.has('resp-bravo-2')).toBe(true);

    // Assignment rejected triggers dynamic reassessment
    const revisedPromise = waitForEvent<AiPlanEventPayload>(officerDiv1, 'ai:plan:revised');
    const rejectAck = await emitWithAck(responder1, 'assignment:rejected', {
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      assignmentId: 'asg-1',
      incidentId: 'inc-sim-1',
      reason: 'Vehicle axle damaged on forest road',
    });
    expect(rejectAck.ok).toBe(true);

    const revised = await revisedPromise;
    expect(revised.requiresOfficerApproval).toBe(true);
    expect(revised.triggerReason).toContain('rejected');
  });
});
