import crypto from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Logger } from 'pino';
import { createAuthVerifier } from './adapters/auth/auth-verifier.factory';
import { InMemoryPersistenceAndGeoAdapter } from './adapters/mock/in-memory-adapters';
import { PgClientManager } from './adapters/postgres/pg-client';
import { PgPersistenceAdapter } from './adapters/postgres/pg-persistence.adapter';
import { PostGisGeospatialRepository } from './adapters/postgres/postgis-geo.repository';
import { createRoutingProvider } from './adapters/routing/routing-provider';
import { loadEnv, type AppEnv } from './config/env';
import { createLogger } from './config/logger';
import { AuthVerificationError, type AuthenticatedUser, type AuthVerifier } from './contracts/auth.contract';
import type {
  AiPlanEventPayload,
  AlertPublishedPayload,
  AssignmentEventPayload,
  IncidentEventPayload,
  SightingCreatedPayload,
} from './contracts/events.contract';
import { roomName, type AckResponse } from './contracts/events.contract';
import type { GeospatialRepositoryPort, PersistencePort } from './contracts/persistence.contract';
import type { OperationalStateStore } from './contracts/redis.contract';
import type { RoutingProvider } from './contracts/routing.contract';
import { GeofenceEngine } from './geo/geofence-engine';
import { createSpatialClusteringConfigFromEnv, SpatialClusteringService } from './geo/spatial-clustering';
import { GpsTrackingEngine } from './gps/gps-engine';
import { PatrolReassessmentService } from './patrol/reassessment-service';
import { PatrolSuitabilityEngine } from './patrol/suitability-engine';
import { InMemoryOperationalStore } from './redis/in-memory-operational-store';
import { RedisManager } from './redis/redis-manager';
import { RedisOperationalStore } from './redis/redis-operational-store';
import { AiSpatialService } from './services/ai-spatial.service';
import { createRealtimeSocketServer, type RealtimeSocketServerInstance } from './socket/socket-server';

export interface Member3RuntimeOptions {
  env?: AppEnv;
  logger?: Logger;
  authVerifier?: AuthVerifier;
  persistence?: PersistencePort;
  geospatialRepo?: GeospatialRepositoryPort;
  stateStore?: OperationalStateStore;
  routingProvider?: RoutingProvider;
  redisManager?: RedisManager;
  pgManager?: PgClientManager;
  useInMemoryPersistence?: boolean;
  disableExternalConnections?: boolean;
  enableStaleSweep?: boolean;
  staleSweepIntervalMs?: number;
  staleSweepDivisionIds?: string[] | (() => Promise<string[]> | string[]);
}

export interface Member3Runtime {
  env: AppEnv;
  httpServer: http.Server;
  socketServer: RealtimeSocketServerInstance;
  stateStore: OperationalStateStore;
  persistence: PersistencePort;
  geospatialRepo: GeospatialRepositoryPort;
  gpsEngine: GpsTrackingEngine;
  geofenceEngine: GeofenceEngine;
  clusteringService: SpatialClusteringService;
  suitabilityEngine: PatrolSuitabilityEngine;
  reassessmentService: PatrolReassessmentService;
  aiSpatialService: AiSpatialService;
  redisManager?: RedisManager;
  pgManager?: PgClientManager;
  start: (port?: number, host?: string) => Promise<{ port: number; host: string }>;
  shutdown: () => Promise<void>;
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'access-control-allow-origin': '*',
  });
  res.end(payload);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : null;
}

function extractBearerToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

async function authenticateHttpRequest(
  req: IncomingMessage,
  authVerifier: AuthVerifier,
): Promise<AuthenticatedUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  return authVerifier.verifyToken(token);
}

export async function createMember3Runtime(options: Member3RuntimeOptions = {}): Promise<Member3Runtime> {
  const env = options.env ?? loadEnv();
  const logger = options.logger ?? createLogger(env.LOG_LEVEL);
  const authVerifier = options.authVerifier ?? createAuthVerifier(env);
  const routingProvider = options.routingProvider ?? createRoutingProvider(env, logger);

  let redisManager = options.redisManager;
  let pgManager = options.pgManager;
  let stateStore = options.stateStore;
  let persistence = options.persistence;
  let geospatialRepo = options.geospatialRepo;

  if (!stateStore) {
    const fallbackMemoryStore = new InMemoryOperationalStore({ env });
    if (options.disableExternalConnections) {
      stateStore = fallbackMemoryStore;
    } else {
      redisManager = redisManager ?? new RedisManager({ env, logger });
      await redisManager.connect();
      stateStore = new RedisOperationalStore({
        redisManager,
        env,
        logger,
        fallbackStore: fallbackMemoryStore,
      });
    }
  }

  if (!persistence || !geospatialRepo) {
    if (options.useInMemoryPersistence || options.disableExternalConnections) {
      const inMemory = new InMemoryPersistenceAndGeoAdapter();
      persistence = persistence ?? inMemory;
      geospatialRepo = geospatialRepo ?? inMemory;
    } else {
      pgManager = pgManager ?? new PgClientManager({ env, log: logger });
      persistence = persistence ?? new PgPersistenceAdapter(pgManager);
      geospatialRepo =
        geospatialRepo ??
        new PostGisGeospatialRepository(pgManager, {
          publicFuzzRadiusMeters: env.GEO_PUBLIC_FUZZ_RADIUS_METERS,
        });
    }
  }

  const geofenceEngine = new GeofenceEngine(geospatialRepo, persistence, stateStore, {
    log: logger,
  });

  const clusteringService = new SpatialClusteringService(
    geospatialRepo,
    createSpatialClusteringConfigFromEnv(env),
  );

  const suitabilityEngine = new PatrolSuitabilityEngine({
    routingProvider,
    gpsStaleThresholdSeconds: env.GPS_STALE_THRESHOLD_SECONDS,
  });

  let socketServerRef: RealtimeSocketServerInstance | null = null;

  const reassessmentService = new PatrolReassessmentService({
    persistence,
    geospatialRepo,
    stateStore,
    suitabilityEngine,
    logger,
    onPlanRevised: async ({ rooms, payload }) => {
      if (!socketServerRef) return;
      await socketServerRef.broadcaster.emitToRooms(rooms, 'ai:plan:revised', payload);
    },
  });

  const knownDivisions = new Set<string>();

  const gpsEngine = new GpsTrackingEngine({
    env,
    persistence,
    stateStore,
    logger,
    onLocationBroadcast: async ({ rooms, payload }) => {
      knownDivisions.add(payload.divisionId);
      if (!socketServerRef) return;
      await socketServerRef.broadcaster.emitToRooms(rooms, 'responder:location:broadcast', payload, {
        persistAudit: false,
      });
    },
    onGeofenceCheck: async ({ responder, location }) => {
      const transitions = await geofenceEngine.evaluatePosition({
        entityType: 'responder',
        entityId: responder.id,
        divisionId: responder.divisionId,
        point: { latitude: location.latitude, longitude: location.longitude },
        occurredAt: location.recordedAt,
      });

      if (!socketServerRef || transitions.length === 0) return;

      for (const transition of transitions) {
        await socketServerRef.broadcaster.broadcastGeofenceTransition(transition);
      }
    },
  });

  const aiSpatialService = new AiSpatialService({
    env,
    persistence,
    geospatialRepo,
    stateStore,
    suitabilityEngine,
    clusteringService,
  });

  const httpServer = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'gajasentinel-member3-realtime-geo',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/ready') {
      const redisHealth = await stateStore.getHealth();
      const pgHealth = pgManager
        ? await pgManager.getHealth()
        : { connected: true, postgisVersion: 'in-memory', degraded: false };
      const ready = pgHealth.connected;
      sendJson(res, ready ? 200 : 503, {
        status: ready ? (redisHealth.degraded ? 'degraded' : 'ready') : 'unavailable',
        redis: redisHealth,
        postgres: pgHealth,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Internal authenticated bridge endpoint for Member 2 Next.js API mutations
    if (req.method === 'POST' && reqUrl.pathname === '/internal/events/publish') {
      const expectedSecret =
        env.AUTH_JWT_SECRET?.trim() || process.env.JWT_SECRET?.trim();
      const providedSecret = req.headers['x-internal-secret'];
      if (
        !expectedSecret ||
        typeof providedSecret !== 'string' ||
        providedSecret.length !== expectedSecret.length ||
        !crypto.timingSafeEqual(Buffer.from(providedSecret), Buffer.from(expectedSecret))
      ) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Invalid internal secret.' });
        return;
      }

      try {
        const body = (await readJsonBody(req)) as {
          eventName?: string;
          divisionId?: string;
          actorUserId?: string;
          payload?: Record<string, unknown>;
        } | null;

        if (!body?.eventName || !body.payload) {
          sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'Missing eventName or payload.' });
          return;
        }

        const divisionId =
          body.divisionId ||
          (typeof body.payload.divisionId === 'string' ? body.payload.divisionId : 'Odisha Forest Division');
        knownDivisions.add(divisionId);

        switch (body.eventName) {
          case 'sighting:created':
            await socketServer.broadcaster.broadcastSightingOrIncident(
              'sighting:created',
              body.payload as unknown as SightingCreatedPayload,
              { actorUserId: body.actorUserId },
            );
            break;
          case 'incident:created':
          case 'incident:verified':
          case 'incident:updated':
            await socketServer.broadcaster.broadcastSightingOrIncident(
              body.eventName,
              body.payload as unknown as IncidentEventPayload,
              { actorUserId: body.actorUserId },
            );
            if (
              body.eventName === 'incident:verified' &&
              typeof body.payload.incidentId === 'string' &&
              body.payload.incidentId.length > 0
            ) {
              void reassessmentService
                .handleIncidentVerified(body.payload.incidentId)
                .catch((reassessErr) => {
                  logger.warn(
                    { err: reassessErr, incidentId: body.payload?.incidentId, divisionId },
                    'Non-blocking patrol reassessment on incident:verified failed',
                  );
                });
            }
            break;
          case 'assignment:created':
          case 'assignment:updated':
            await socketServer.broadcaster.broadcastAssignment(
              body.eventName,
              body.payload as unknown as AssignmentEventPayload,
              { actorUserId: body.actorUserId },
            );
            break;
          case 'ai:plan:generated':
          case 'ai:plan:revised':
            await socketServer.broadcaster.broadcastAiPlan(
              body.eventName,
              body.payload as unknown as AiPlanEventPayload,
              { actorUserId: body.actorUserId },
            );
            break;
          case 'alert:published':
            await socketServer.broadcaster.broadcastAlertPublished(
              body.payload as unknown as AlertPublishedPayload,
              { actorUserId: body.actorUserId },
            );
            break;
          default:
            sendJson(res, 400, { error: 'UNSUPPORTED_EVENT', message: `Unsupported event: ${body.eventName}` });
            return;
        }

        sendJson(res, 200, { ok: true, eventName: body.eventName });
        return;
      } catch (err) {
        logger.warn({ err }, 'Failed to publish internal domain event');
        sendJson(res, 400, { error: 'BAD_REQUEST', message: 'Invalid JSON payload.' });
        return;
      }
    }

    // Authenticated read-only spatial endpoints for Member 1 (maps) & Member 4 (AI Commander)
    if (reqUrl.pathname.startsWith('/api/v1/')) {
      let user: AuthenticatedUser | null = null;
      try {
        user = await authenticateHttpRequest(req, authVerifier);
      } catch (err) {
        if (err instanceof AuthVerificationError) {
          sendJson(res, 401, { error: err.code, message: err.message });
          return;
        }
        sendJson(res, 500, { error: 'AUTH_ERROR', message: 'Authentication check failed.' });
        return;
      }

      if (!user) {
        sendJson(res, 401, { error: 'UNAUTHENTICATED', message: 'Bearer token required.' });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/api/v1/geo/snapshot') {
        const divisionId = reqUrl.searchParams.get('divisionId') ?? user.divisionId;
        if (user.role !== 'admin' && divisionId !== user.divisionId) {
          sendJson(res, 403, { error: 'FORBIDDEN', message: 'Cross-division snapshot access denied.' });
          return;
        }
        const includeSensitiveLocations = user.role !== 'citizen';
        const snapshot = await geospatialRepo.findMapSnapshot(divisionId, includeSensitiveLocations);
        sendJson(res, 200, { divisionId, includeSensitiveLocations, ...snapshot });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/api/v1/patrol/responders/available') {
        if (user.role === 'citizen') {
          sendJson(res, 403, { error: 'FORBIDDEN', message: 'Citizens cannot access responder availability.' });
          return;
        }
        const divisionId = reqUrl.searchParams.get('divisionId') ?? user.divisionId;
        if (user.role !== 'admin' && divisionId !== user.divisionId) {
          sendJson(res, 403, { error: 'FORBIDDEN', message: 'Cross-division responder query denied.' });
          return;
        }
        const responders = await aiSpatialService.getAvailableResponders(divisionId);
        sendJson(res, 200, { divisionId, responders });
        return;
      }

      const aiContextMatch = /^\/api\/v1\/ai\/incidents\/([^/]+)\/context$/.exec(reqUrl.pathname);
      if (req.method === 'GET' && aiContextMatch) {
        if (user.role === 'citizen') {
          sendJson(res, 403, { error: 'FORBIDDEN', message: 'Citizens cannot access operational AI context.' });
          return;
        }
        const incidentId = decodeURIComponent(aiContextMatch[1]);
        const context = await aiSpatialService.getIncidentSpatialContext(incidentId);
        if (!context) {
          sendJson(res, 404, { error: 'NOT_FOUND', message: 'Incident not found.' });
          return;
        }
        if (user.role !== 'admin' && context.incident.divisionId !== user.divisionId) {
          sendJson(res, 403, { error: 'FORBIDDEN', message: 'Cross-division incident context denied.' });
          return;
        }
        sendJson(res, 200, context);
        return;
      }

      const aiCandidatesMatch = /^\/api\/v1\/ai\/incidents\/([^/]+)\/candidates$/.exec(reqUrl.pathname);
      if (req.method === 'GET' && aiCandidatesMatch) {
        if (user.role !== 'officer' && user.role !== 'admin') {
          sendJson(res, 403, { error: 'FORBIDDEN', message: 'Only officers or admins can view candidate recommendations.' });
          return;
        }
        const incidentId = decodeURIComponent(aiCandidatesMatch[1]);
        const incident = await persistence.getIncidentById(incidentId);
        if (!incident) {
          sendJson(res, 404, { error: 'NOT_FOUND', message: 'Incident not found.' });
          return;
        }
        if (user.role !== 'admin' && incident.divisionId !== user.divisionId) {
          sendJson(res, 403, { error: 'FORBIDDEN', message: 'Cross-division candidate recommendation denied.' });
          return;
        }
        const capsParam = reqUrl.searchParams.get('capabilities');
        const requiredCapabilities = capsParam
          ? capsParam.split(',').map((c) => c.trim()).filter(Boolean)
          : undefined;
        const candidates = await aiSpatialService.recommendPatrolCandidates({
          incidentId,
          requiredCapabilities,
        });
        sendJson(res, 200, { incidentId, requiresOfficerApproval: true, candidates });
        return;
      }
    }

    sendJson(res, 404, { error: 'NOT_FOUND', message: 'Route not found.' });
  });

  const socketServer = createRealtimeSocketServer(httpServer, {
    env,
    logger,
    authVerifier,
    stateStore,
    persistence,
    redisAdapterFactory: () => {
      if (!redisManager) return null;
      const adapterClients = redisManager.getAdapterClients();
      if (!adapterClients) return null;
      return createAdapter(adapterClients.pubClient, adapterClients.subClient);
    },
    handlers: {
      onLocationUpdate: async ({ user, payload }): Promise<AckResponse> => {
        return gpsEngine.processLocationUpdate(user, payload, { skipDedupe: true });
      },

      onStatusUpdate: async ({ user, payload, broadcaster }) => {
        const responder = user.responderId
          ? await persistence.getResponderById(user.responderId)
          : await persistence.getResponderByUserId(user.userId);

        if (!responder) {
          return {
            ok: false,
            eventId: payload.eventId,
            serverTimestamp: new Date().toISOString(),
            errorCode: 'FORBIDDEN',
            message: 'No registered responder record found for authenticated user.',
          };
        }

        const previousStatus = responder.status;
        await persistence.updateResponderStatus(responder.id, payload.status, {
          activeDuty: payload.activeDuty,
          trackingConsent: payload.trackingConsent,
        });
        await stateStore.refreshPresence(responder.id, payload.status);

        const presence = await stateStore.getPresence(responder.id);
        await broadcaster.broadcastResponderStatusChanged({
          eventId: payload.eventId,
          timestamp: payload.timestamp,
          responderId: responder.id,
          divisionId: responder.divisionId,
          previousStatus,
          status: payload.status,
          isOnline: presence?.isOnline ?? payload.status !== 'offline',
          lastSeenAt: presence?.lastSeenAt ?? new Date().toISOString(),
          reason: payload.reason,
        });

        if (
          payload.status === 'unavailable' ||
          payload.status === 'offline' ||
          payload.status === 'available'
        ) {
          await reassessmentService.handleResponderStateChange({
            divisionId: responder.divisionId,
            responderId: responder.id,
            triggerReason: `Responder ${responder.teamName} status changed from ${previousStatus} to ${payload.status}`,
          });
        }
      },

      onAssignmentAccepted: async ({ user, payload, broadcaster }) => {
        if (!user.responderId) return;
        await broadcaster.broadcastAssignment('assignment:updated', {
          eventId: payload.eventId,
          timestamp: payload.timestamp,
          assignmentId: payload.assignmentId,
          incidentId: payload.incidentId,
          responderId: user.responderId,
          divisionId: user.divisionId,
          status: 'accepted',
        });
      },

      onAssignmentRejected: async ({ user, payload, broadcaster }) => {
        if (!user.responderId) return;
        await broadcaster.broadcastAssignment('assignment:updated', {
          eventId: payload.eventId,
          timestamp: payload.timestamp,
          assignmentId: payload.assignmentId,
          incidentId: payload.incidentId,
          responderId: user.responderId,
          divisionId: user.divisionId,
          status: 'rejected',
          reason: payload.reason,
        });

        await reassessmentService.handleAssignmentRejected({
          incidentId: payload.incidentId,
          responderId: user.responderId,
          reason: payload.reason,
        });
      },

      onResponderArrived: async ({ user, payload, broadcaster }) => {
        if (!user.responderId) return;
        await broadcaster.broadcastAssignment('assignment:updated', {
          eventId: payload.eventId,
          timestamp: payload.timestamp,
          assignmentId: payload.assignmentId,
          incidentId: payload.incidentId,
          responderId: user.responderId,
          divisionId: user.divisionId,
          status: 'arrived',
        });
      },

      onObstructionReported: async ({ user, payload, broadcaster }) => {
        const obstruction = await persistence.saveRoadObstruction({
          id: `obs-${crypto.randomUUID()}`,
          divisionId: user.divisionId,
          incidentId: payload.incidentId,
          reportedByUserId: user.userId,
          description: payload.description,
          severity: payload.severity,
          location: {
            latitude: payload.latitude,
            longitude: payload.longitude,
          },
          radiusMeters: payload.radiusMeters,
          reportedAt: payload.timestamp,
        });

        await broadcaster.broadcastRouteObstruction({
          eventId: payload.eventId,
          timestamp: payload.timestamp,
          obstructionId: obstruction.id,
          divisionId: obstruction.divisionId,
          incidentId: obstruction.incidentId,
          assignmentId: payload.assignmentId,
          reportedByResponderId: user.responderId,
          latitude: obstruction.location.latitude,
          longitude: obstruction.location.longitude,
          radiusMeters: obstruction.radiusMeters,
          severity: obstruction.severity,
          description: obstruction.description,
        });

        await reassessmentService.handleObstructionReported(obstruction);
      },
    },
  });

  socketServerRef = socketServer;

  if (options.enableStaleSweep) {
    const divisionResolver =
      options.staleSweepDivisionIds ?? (async () => Array.from(knownDivisions));
    gpsEngine.startStaleSweep({
      divisionIds: divisionResolver,
      intervalMs: options.staleSweepIntervalMs ?? 30_000,
      onStaleDetected: async (divisionId, staleList) => {
        for (const item of staleList) {
          await socketServer.broadcaster.broadcastNotification({
            eventId: `stale-${crypto.randomUUID()}`,
            timestamp: new Date().toISOString(),
            notificationId: `notif-${crypto.randomUUID()}`,
            divisionId,
            category: 'stale_gps',
            severity: 'warning',
            title: 'Responder GPS signal stale',
            body: `Responder ${item.responderId} last reported ${item.ageSeconds}s ago.`,
            metadata: { ...item },
          });
          await reassessmentService.handleStaleGps({
            divisionId,
            responderId: item.responderId,
            ageSeconds: item.ageSeconds,
          });
        }
      },
    });
  }

  let shuttingDown = false;

  async function start(port = env.REALTIME_PORT, host = env.REALTIME_HOST): Promise<{ port: number; host: string }> {
    await new Promise<void>((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        httpServer.off('error', reject);
        resolve();
      });
    });

    const address = httpServer.address();
    const resolvedPort = typeof address === 'object' && address ? address.port : port;
    logger.info(
      { host, port: resolvedPort, env: env.NODE_ENV, authMode: env.AUTH_PROVIDER_MODE },
      'GAJASENTINEL Member 3 Real-Time & Geospatial server listening',
    );
    return { port: resolvedPort, host };
  }

  async function shutdown(): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down Member 3 Real-Time & Geospatial server');
    gpsEngine.stopStaleSweep();
    await socketServer.close();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
    if (redisManager) {
      await redisManager.shutdown();
    }
    if (pgManager) {
      await pgManager.shutdown();
    }
    logger.info('Member 3 shutdown complete');
  }

  return {
    env,
    httpServer,
    socketServer,
    stateStore,
    persistence,
    geospatialRepo,
    gpsEngine,
    geofenceEngine,
    clusteringService,
    suitabilityEngine,
    reassessmentService,
    aiSpatialService,
    redisManager,
    pgManager,
    start,
    shutdown,
  };
}

export async function runStandaloneServer(): Promise<void> {
  const runtime = await createMember3Runtime({
    useInMemoryPersistence: process.env.USE_IN_MEMORY_PERSISTENCE === 'true',
    enableStaleSweep: true,
  });
  await runtime.start();

  const onSignal = (signal: string) => {
    runtime.httpServer.emit('shutdown', signal);
    void runtime.shutdown().finally(() => process.exit(0));
  };

  process.once('SIGINT', () => onSignal('SIGINT'));
  process.once('SIGTERM', () => onSignal('SIGTERM'));
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  void runStandaloneServer().catch((error) => {
    console.error('Fatal error starting Member 3 server:', error);
    process.exit(1);
  });
}

export { roomName };
