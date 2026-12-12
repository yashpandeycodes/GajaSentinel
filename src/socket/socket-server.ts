import type { Server as HttpServer } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import type { Logger } from 'pino';
import { Server, type DefaultEventsMap, type Socket } from 'socket.io';
import type { z } from 'zod';
import type { AppEnv } from '../config/env';
import {
  AuthVerificationError,
  type AuthenticatedUser,
  type AuthVerifier,
} from '../contracts/auth.contract';
import {
  assignmentAcceptedSchema,
  assignmentRejectedSchema,
  eventsRecoverPayloadSchema,
  responderArrivedSchema,
  responderLocationUpdateSchema,
  responderStatusUpdateSchema,
  roomSubscribePayloadSchema,
  routeObstructionReportedSchema,
  type AckFailure,
  type AckResponse,
  type ResponderLocationUpdateInput,
  type ResponderStatusUpdateInput,
  type RoomKind,
  type RouteObstructionReportedInput,
} from '../contracts/events.contract';
import type { PersistencePort } from '../contracts/persistence.contract';
import type { BufferedDomainEvent, OperationalStateStore } from '../contracts/redis.contract';
import { RealtimeEventBroadcaster, type ServerToClientEventMap } from './event-broadcaster';
import {
  canEmitClientEvent,
  canJoinRoom,
  canRecoverRoom,
  getDefaultRoomsForUser,
  parseRoomName,
  resolveRoomNameForUser,
  type RoomAuthorizationContext,
} from './room-authorizer';

export type AssignmentAcceptedInput = z.infer<typeof assignmentAcceptedSchema>;
export type AssignmentRejectedInput = z.infer<typeof assignmentRejectedSchema>;
export type ResponderArrivedInput = z.infer<typeof responderArrivedSchema>;

export type AckCallback<T = unknown> = (response: AckResponse<T>) => void;

export interface ClientToServerEvents {
  'responder:location:update': (payload: unknown, ack?: AckCallback) => void;
  'responder:status:update': (payload: unknown, ack?: AckCallback) => void;
  'assignment:accepted': (payload: unknown, ack?: AckCallback) => void;
  'assignment:rejected': (payload: unknown, ack?: AckCallback) => void;
  'responder:arrived': (payload: unknown, ack?: AckCallback) => void;
  'route:obstruction:reported': (payload: unknown, ack?: AckCallback) => void;
  'room:subscribe': (payload: unknown, ack?: AckCallback<{ room: string }>) => void;
  'room:unsubscribe': (payload: unknown, ack?: AckCallback<{ room: string }>) => void;
  'events:recover': (
    payload: unknown,
    ack?: AckCallback<{ room: string; events: BufferedDomainEvent[] }>,
  ) => void;
}

export type ServerToClientEvents = {
  [K in keyof ServerToClientEventMap]: (payload: ServerToClientEventMap[K]) => void;
};

export interface SocketSessionData {
  user: AuthenticatedUser;
}

export type TypedSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  SocketSessionData
>;

export type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  SocketSessionData
>;

export interface SocketHandlerContext<TPayload> {
  user: AuthenticatedUser;
  payload: TPayload;
  socketId: string;
  broadcaster: RealtimeEventBroadcaster;
}

export type HandlerResult = AckResponse | void;

export interface RealtimeSocketHandlers {
  onLocationUpdate?: (
    ctx: SocketHandlerContext<ResponderLocationUpdateInput>,
  ) => Promise<HandlerResult> | HandlerResult;
  onStatusUpdate?: (
    ctx: SocketHandlerContext<ResponderStatusUpdateInput>,
  ) => Promise<HandlerResult> | HandlerResult;
  onAssignmentAccepted?: (
    ctx: SocketHandlerContext<AssignmentAcceptedInput>,
  ) => Promise<HandlerResult> | HandlerResult;
  onAssignmentRejected?: (
    ctx: SocketHandlerContext<AssignmentRejectedInput>,
  ) => Promise<HandlerResult> | HandlerResult;
  onResponderArrived?: (
    ctx: SocketHandlerContext<ResponderArrivedInput>,
  ) => Promise<HandlerResult> | HandlerResult;
  onObstructionReported?: (
    ctx: SocketHandlerContext<RouteObstructionReportedInput>,
  ) => Promise<HandlerResult> | HandlerResult;
  resolveIncidentDivision?: (
    incidentId: string,
  ) => Promise<string | null | undefined> | string | null | undefined;
  resolveResponderDivision?: (
    responderId: string,
  ) => Promise<string | null | undefined> | string | null | undefined;
}

export interface CreateRealtimeSocketServerDeps {
  env: AppEnv;
  logger: Logger;
  authVerifier: AuthVerifier;
  stateStore: OperationalStateStore;
  persistence?: PersistencePort;
  redisAdapterFactory?: () => ReturnType<typeof import('@socket.io/redis-adapter').createAdapter> | null;
  handlers?: RealtimeSocketHandlers;
}

export interface RealtimeSocketServerInstance {
  io: TypedSocketServer;
  broadcaster: RealtimeEventBroadcaster;
  close: () => Promise<void>;
}

function nowIso(): string {
  return new Date().toISOString();
}

function extractEventId(rawPayload: unknown): string | undefined {
  if (rawPayload && typeof rawPayload === 'object' && 'eventId' in rawPayload) {
    const candidate = (rawPayload as Record<string, unknown>).eventId;
    if (typeof candidate === 'string' && candidate.length > 0) {
      return candidate;
    }
  }
  return undefined;
}

function sendAck<T>(ack: AckCallback<T> | undefined, response: AckResponse<T>): void {
  if (typeof ack === 'function') {
    ack(response);
  }
}

function buildAckFailure(
  errorCode: AckFailure['errorCode'],
  message: string,
  eventId?: string,
  retryable?: boolean,
): AckFailure {
  return {
    ok: false,
    ...(eventId ? { eventId } : {}),
    serverTimestamp: nowIso(),
    errorCode,
    message,
    ...(retryable !== undefined ? { retryable } : {}),
  };
}

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'payload'}: ${issue.message}`)
    .join('; ');
}

function extractHandshakeToken(socket: TypedSocket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string') {
    const trimmed = authToken.trim();
    if (trimmed.length > 0) {
      return trimmed.toLowerCase().startsWith('bearer ') ? trimmed.slice(7).trim() : trimmed;
    }
  }

  const authHeader = socket.handshake.headers.authorization;
  if (typeof authHeader === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match && match[1].trim().length > 0) {
      return match[1].trim();
    }
  }

  return null;
}

function createHandshakeError(code: string, message: string): Error & { data: { code: string; message: string } } {
  const err = new Error(`${code}: ${message}`) as Error & { data: { code: string; message: string } };
  err.data = { code, message };
  return err;
}

function parseCorsOrigin(rawOrigins: string): string | string[] {
  const origins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (origins.length === 0 || origins.includes('*')) {
    return '*';
  }
  return origins;
}

function isAckResponse(value: unknown): value is AckResponse {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'ok' in value &&
      typeof (value as { ok?: unknown }).ok === 'boolean',
  );
}

/**
 * Creates and wires the Socket.IO real-time subsystem with JWT/backend handshake
 * authentication, strict room isolation, Zod validation, event deduplication,
 * missed-event recovery, and optional Redis pub/sub adapter scaling.
 */
export function createRealtimeSocketServer(
  httpServer: HttpServer | HttpsServer,
  deps: CreateRealtimeSocketServerDeps,
): RealtimeSocketServerInstance {
  const { env, logger, authVerifier, stateStore, persistence, handlers = {} } = deps;

  const io: TypedSocketServer = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    DefaultEventsMap,
    SocketSessionData
  >(httpServer, {
    cors: {
      origin: parseCorsOrigin(env.CORS_ALLOWED_ORIGINS),
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  if (env.REDIS_ENABLE_ADAPTER && deps.redisAdapterFactory) {
    try {
      const adapter = deps.redisAdapterFactory();
      if (adapter) {
        io.adapter(adapter);
        logger.info('Socket.IO Redis adapter attached for multi-instance fanout');
      }
    } catch (error) {
      logger.warn(
        { err: error },
        'Failed to attach Socket.IO Redis adapter; continuing with in-memory adapter',
      );
    }
  }

  const broadcaster = new RealtimeEventBroadcaster({
    io,
    stateStore,
    persistence,
    logger,
    publicFuzzRadiusMeters: env.GEO_PUBLIC_FUZZ_RADIUS_METERS,
  });

  async function resolveRoomContext(
    roomKind: RoomKind,
    targetId: string,
  ): Promise<RoomAuthorizationContext> {
    try {
      if (roomKind === 'incident') {
        const fromHandler = await handlers.resolveIncidentDivision?.(targetId);
        if (fromHandler) {
          return { incidentDivisionId: fromHandler };
        }
        if (persistence) {
          const incident = await persistence.getIncidentById(targetId);
          if (incident) {
            return { incidentDivisionId: incident.divisionId };
          }
        }
        return {};
      }

      if (roomKind === 'responder') {
        const fromHandler = await handlers.resolveResponderDivision?.(targetId);
        if (fromHandler) {
          return { responderDivisionId: fromHandler };
        }
        if (persistence) {
          const responder = await persistence.getResponderById(targetId);
          if (responder) {
            return { responderDivisionId: responder.divisionId };
          }
        }
        return {};
      }
    } catch (error) {
      logger.warn({ err: error, roomKind, targetId }, 'Failed to resolve room division context');
    }

    return {};
  }

  // Handshake authentication middleware: never trust client-supplied identity claims.
  io.use(async (socket, next) => {
    const token = extractHandshakeToken(socket);
    if (!token) {
      next(createHandshakeError('UNAUTHENTICATED', 'Missing authentication token in handshake.'));
      return;
    }

    try {
      const user = await authVerifier.verifyToken(token);
      socket.data.user = user;
      next();
    } catch (error) {
      if (error instanceof AuthVerificationError) {
        logger.warn(
          { socketId: socket.id, code: error.code },
          'Socket handshake authentication rejected',
        );
        next(createHandshakeError(error.code, error.message));
        return;
      }

      logger.error({ err: error, socketId: socket.id }, 'Unexpected error during socket handshake auth');
      next(createHandshakeError('AUTH_UNAVAILABLE', 'Authentication verification failed.'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    const defaultRooms = getDefaultRoomsForUser(user);

    // Run room join and presence registration asynchronously without delaying
    // synchronous listener attachment (prevents dropping events emitted right on 'connect').
    const connectionSetupPromise = (async () => {
      await socket.join(defaultRooms);

      if (user.responderId && user.role !== 'citizen') {
        try {
          await stateStore.markSocketConnected({
            responderId: user.responderId,
            userId: user.userId,
            divisionId: user.divisionId,
            socketId: socket.id,
          });
        } catch (error) {
          logger.warn(
            { err: error, responderId: user.responderId, socketId: socket.id },
            'Failed to mark responder presence online on socket connect',
          );
        }
      }

      logger.info(
        {
          socketId: socket.id,
          userId: user.userId,
          role: user.role,
          divisionId: user.divisionId,
          responderId: user.responderId,
          rooms: defaultRooms,
        },
        'Authenticated socket connected',
      );
    })();

    const registerDomainEventHandler = <
      TEvent extends
        | 'responder:location:update'
        | 'responder:status:update'
        | 'assignment:accepted'
        | 'assignment:rejected'
        | 'responder:arrived'
        | 'route:obstruction:reported',
      TSchema extends z.ZodType<{ eventId: string }>,
    >(
      eventName: TEvent,
      schema: TSchema,
      handler?: (
        ctx: SocketHandlerContext<z.infer<TSchema>>,
      ) => Promise<HandlerResult> | HandlerResult,
      getPayloadResponderId?: (payload: z.infer<TSchema>) => string | undefined,
    ): void => {
      const listener = async (rawPayload: unknown, ack?: AckCallback): Promise<void> => {
        await connectionSetupPromise;
        const parsed = schema.safeParse(rawPayload);
        if (!parsed.success) {
          sendAck(
            ack,
            buildAckFailure('VALIDATION_ERROR', formatZodIssues(parsed.error), extractEventId(rawPayload)),
          );
          return;
        }

        const payload = parsed.data;
        const payloadResponderId = getPayloadResponderId?.(payload);
        const authz = canEmitClientEvent(user, eventName, payloadResponderId);
        if (!authz.allowed) {
          logger.warn(
            {
              socketId: socket.id,
              userId: user.userId,
              role: user.role,
              eventName,
              eventId: payload.eventId,
              reason: authz.reason,
            },
            'Unauthorized client event blocked',
          );
          sendAck(
            ack,
            buildAckFailure('FORBIDDEN', authz.reason ?? 'Forbidden client event.', payload.eventId),
          );
          return;
        }

        let claimed = true;
        try {
          claimed = await stateStore.claimEventId(payload.eventId, env.EVENT_DEDUPE_TTL_SECONDS);
        } catch (error) {
          logger.warn(
            { err: error, eventName, eventId: payload.eventId },
            'Event deduplication check failed; continuing gracefully',
          );
        }

        if (!claimed) {
          sendAck(ack, {
            ok: true,
            eventId: payload.eventId,
            serverTimestamp: nowIso(),
            deduplicated: true,
          });
          return;
        }

        if (!handler) {
          sendAck(ack, {
            ok: true,
            eventId: payload.eventId,
            serverTimestamp: nowIso(),
          });
          return;
        }

        try {
          const result = await handler({
            user,
            payload,
            socketId: socket.id,
            broadcaster,
          });

          if (isAckResponse(result)) {
            sendAck(ack, result);
          } else {
            sendAck(ack, {
              ok: true,
              eventId: payload.eventId,
              serverTimestamp: nowIso(),
            });
          }
        } catch (error) {
          logger.error(
            { err: error, eventName, eventId: payload.eventId, userId: user.userId },
            'Error handling client socket event',
          );
          sendAck(
            ack,
            buildAckFailure('INTERNAL_ERROR', 'Failed to process event.', payload.eventId, true),
          );
        }
      };

      // Socket.IO's strict generic listener conditional type cannot resolve over a union TEvent.
      (socket.on as (event: TEvent, cb: typeof listener) => TypedSocket)(eventName, listener);
    };

    registerDomainEventHandler(
      'responder:location:update',
      responderLocationUpdateSchema,
      handlers.onLocationUpdate,
      (payload) => payload.responderId,
    );

    registerDomainEventHandler(
      'responder:status:update',
      responderStatusUpdateSchema,
      handlers.onStatusUpdate,
      (payload) => payload.responderId,
    );

    registerDomainEventHandler(
      'assignment:accepted',
      assignmentAcceptedSchema,
      handlers.onAssignmentAccepted,
    );

    registerDomainEventHandler(
      'assignment:rejected',
      assignmentRejectedSchema,
      handlers.onAssignmentRejected,
    );

    registerDomainEventHandler(
      'responder:arrived',
      responderArrivedSchema,
      handlers.onResponderArrived,
    );

    registerDomainEventHandler(
      'route:obstruction:reported',
      routeObstructionReportedSchema,
      handlers.onObstructionReported,
    );

    socket.on('room:subscribe', async (rawPayload: unknown, ack?: AckCallback<{ room: string }>) => {
      await connectionSetupPromise;
      const parsed = roomSubscribePayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendAck(ack, buildAckFailure('VALIDATION_ERROR', formatZodIssues(parsed.error)));
        return;
      }

      const { roomKind, targetId } = parsed.data;
      const context = await resolveRoomContext(roomKind, targetId);
      const decision = canJoinRoom(user, roomKind, targetId, context);

      if (!decision.allowed) {
        logger.warn(
          { socketId: socket.id, userId: user.userId, role: user.role, roomKind, targetId },
          'Room subscription denied',
        );
        sendAck(ack, buildAckFailure('FORBIDDEN', decision.reason ?? 'Room subscription forbidden.'));
        return;
      }

      const targetRoom = resolveRoomNameForUser(user, roomKind, targetId);
      await socket.join(targetRoom);

      sendAck(ack, {
        ok: true,
        eventId: `room:subscribe:${targetRoom}`,
        serverTimestamp: nowIso(),
        data: { room: targetRoom },
      });
    });

    socket.on('room:unsubscribe', async (rawPayload: unknown, ack?: AckCallback<{ room: string }>) => {
      await connectionSetupPromise;
      const parsed = roomSubscribePayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendAck(ack, buildAckFailure('VALIDATION_ERROR', formatZodIssues(parsed.error)));
        return;
      }

      const { roomKind, targetId } = parsed.data;
      const targetRoom = resolveRoomNameForUser(user, roomKind, targetId);
      await socket.leave(targetRoom);

      sendAck(ack, {
        ok: true,
        eventId: `room:unsubscribe:${targetRoom}`,
        serverTimestamp: nowIso(),
        data: { room: targetRoom },
      });
    });

    socket.on(
      'events:recover',
      async (
        rawPayload: unknown,
        ack?: AckCallback<{ room: string; events: BufferedDomainEvent[] }>,
      ) => {
        await connectionSetupPromise;
        const parsed = eventsRecoverPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) {
          sendAck(ack, buildAckFailure('VALIDATION_ERROR', formatZodIssues(parsed.error)));
          return;
        }

        const { room, sinceTimestamp, lastEventId, limit } = parsed.data;
        const parsedRoom = parseRoomName(room);
        const context = parsedRoom
          ? await resolveRoomContext(parsedRoom.roomKind, parsedRoom.targetId)
          : undefined;

        const decision = canRecoverRoom(user, room, context);
        if (!decision.allowed || !decision.effectiveRoom) {
          logger.warn(
            { socketId: socket.id, userId: user.userId, role: user.role, room },
            'Event recovery denied',
          );
          sendAck(
            ack,
            buildAckFailure('FORBIDDEN', decision.reason ?? 'Room event recovery forbidden.'),
          );
          return;
        }

        try {
          const events = await stateStore.getRecoveryEvents(decision.effectiveRoom, {
            sinceTimestamp,
            lastEventId,
            limit,
          });

          sendAck(ack, {
            ok: true,
            eventId: `events:recover:${decision.effectiveRoom}`,
            serverTimestamp: nowIso(),
            data: {
              room: decision.effectiveRoom,
              events,
            },
          });
        } catch (error) {
          logger.error(
            { err: error, room: decision.effectiveRoom, userId: user.userId },
            'Failed to recover missed room events',
          );
          sendAck(
            ack,
            buildAckFailure('INTERNAL_ERROR', 'Failed to recover missed events.', undefined, true),
          );
        }
      },
    );

    socket.on('disconnect', async (reason) => {
      await connectionSetupPromise;
      logger.info(
        { socketId: socket.id, userId: user.userId, responderId: user.responderId, reason },
        'Socket disconnected',
      );

      if (user.responderId && user.role !== 'citizen') {
        try {
          await stateStore.markSocketDisconnected({
            responderId: user.responderId,
            socketId: socket.id,
          });
        } catch (error) {
          logger.warn(
            { err: error, responderId: user.responderId, socketId: socket.id },
            'Failed to mark responder socket disconnected',
          );
        }
      }
    });
  });

  async function close(): Promise<void> {
    await io.close();
  }

  return {
    io,
    broadcaster,
    close,
  };
}
