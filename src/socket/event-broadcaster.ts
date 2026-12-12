import type { Logger } from 'pino';
import type { Server } from 'socket.io';
import { logger as defaultLogger } from '../config/logger';
import {
  roomName,
  SERVER_TO_CLIENT_EVENTS,
  type AiPlanEventPayload,
  type AlertPublishedPayload,
  type AssignmentEventPayload,
  type GeofenceTransitionPayload,
  type IncidentClusterUpdatedPayload,
  type IncidentEventPayload,
  type NotificationNewPayload,
  type ResponderLocationBroadcastPayload,
  type ResponderStatusChangedPayload,
  type RouteObstructionBroadcastPayload,
  type SightingCreatedPayload,
} from '../contracts/events.contract';
import { fuzzGeoPoint } from '../contracts/geo-math';
import type { PersistencePort } from '../contracts/persistence.contract';
import type { OperationalStateStore } from '../contracts/redis.contract';
import { publicDivisionRoom, publicIncidentRoom } from './room-authorizer';

const DEFAULT_PUBLIC_FUZZ_RADIUS_METERS = 750;

export interface ServerToClientEventMap {
  'sighting:created': SightingCreatedPayload;
  'incident:created': IncidentEventPayload;
  'incident:updated': IncidentEventPayload;
  'incident:verified': IncidentEventPayload;
  'incident:cluster:updated': IncidentClusterUpdatedPayload;
  'responder:location:broadcast': ResponderLocationBroadcastPayload;
  'responder:status:changed': ResponderStatusChangedPayload;
  'assignment:created': AssignmentEventPayload;
  'assignment:updated': AssignmentEventPayload;
  'ai:plan:generated': AiPlanEventPayload;
  'ai:plan:revised': AiPlanEventPayload;
  'alert:published': AlertPublishedPayload;
  'notification:new': NotificationNewPayload;
  'geofence:transition': GeofenceTransitionPayload;
  'route:obstruction:broadcast': RouteObstructionBroadcastPayload;
}

export type ServerToClientEventName = (typeof SERVER_TO_CLIENT_EVENTS)[number];

export interface EventBroadcasterDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  io: Server<any, any, any, any>;
  stateStore: OperationalStateStore;
  persistence?: PersistencePort;
  logger?: Logger;
  publicFuzzRadiusMeters?: number;
}

export interface BroadcastOptions {
  actorUserId?: string;
  persistAudit?: boolean;
}

export interface SightingIncidentBroadcastOptions extends BroadcastOptions {
  fuzzRadiusMeters?: number;
  includePublic?: boolean;
}

/**
 * Centralized Socket.IO broadcaster ensuring:
 * 1. Every emitted domain event is appended to OperationalStateStore's per-room recovery buffer.
 * 2. Optional PostgreSQL domain audit logging via PersistencePort.
 * 3. Strict division/citizen privacy boundaries: exact wildlife/responder coordinates are
 *    never sent to citizen-accessible `:public` rooms.
 */
export class RealtimeEventBroadcaster {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly io: Server<any, any, any, any>;
  private readonly stateStore: OperationalStateStore;
  private readonly persistence?: PersistencePort;
  private readonly logger: Logger;
  private readonly publicFuzzRadiusMeters: number;

  constructor(deps: EventBroadcasterDeps) {
    this.io = deps.io;
    this.stateStore = deps.stateStore;
    this.persistence = deps.persistence;
    this.logger = deps.logger ?? defaultLogger;
    this.publicFuzzRadiusMeters = deps.publicFuzzRadiusMeters ?? DEFAULT_PUBLIC_FUZZ_RADIUS_METERS;
  }

  /**
   * Emits a typed server-to-client event to a single room and buffers it for recovery.
   */
  async emitToRoom<E extends ServerToClientEventName>(
    room: string,
    eventName: E,
    payload: ServerToClientEventMap[E],
    options?: BroadcastOptions,
  ): Promise<void> {
    await this.emitToRooms([room], eventName, payload, options);
  }

  /**
   * Emits a typed server-to-client event to one or more rooms (deduplicating live socket
   * delivery via Socket.IO `io.to(rooms)`) and appends the event to each room's recovery buffer.
   */
  async emitToRooms<E extends ServerToClientEventName>(
    rooms: string[],
    eventName: E,
    payload: ServerToClientEventMap[E],
    options?: BroadcastOptions,
  ): Promise<void> {
    const targetRooms = Array.from(new Set(rooms.filter((room) => room.length > 0)));
    if (targetRooms.length === 0) return;

    this.io.to(targetRooms).emit(eventName, payload);

    await Promise.all(
      targetRooms.map(async (room) => {
        try {
          await this.stateStore.appendRecoveryEvent({
            eventId: payload.eventId,
            eventName,
            room,
            timestamp: payload.timestamp,
            payload,
          });
        } catch (error) {
          this.logger.warn(
            { err: error, eventId: payload.eventId, eventName, room },
            'Failed to append recovery event to operational state store',
          );
        }
      }),
    );

    const shouldAudit = options?.persistAudit ?? eventName !== 'responder:location:broadcast';
    if (this.persistence && shouldAudit) {
      try {
        await this.persistence.saveDomainEventAudit({
          eventId: payload.eventId,
          eventName,
          room: targetRooms[0],
          actorUserId: options?.actorUserId,
          payload: payload as unknown as Record<string, unknown>,
          occurredAt: payload.timestamp,
        });
      } catch (error) {
        this.logger.warn(
          { err: error, eventId: payload.eventId, eventName, room: targetRooms[0] },
          'Failed to persist domain event audit log',
        );
      }
    }
  }

  /**
   * Broadcasts a sighting or incident event:
   * - Exact coordinates go ONLY to officer/responder/admin rooms (`division:{id}`, `incident:{id}`).
   * - Deterministically fuzzed coordinates (via `fuzzGeoPoint`) go to citizen-safe rooms
   *   (`division:{id}:public`, `incident:{id}:public`) so exact wildlife locations are never leaked.
   */
  async broadcastSightingOrIncident(
    eventName: 'sighting:created',
    payload: SightingCreatedPayload,
    options?: SightingIncidentBroadcastOptions,
  ): Promise<void>;
  async broadcastSightingOrIncident(
    eventName: 'incident:created' | 'incident:updated' | 'incident:verified',
    payload: IncidentEventPayload,
    options?: SightingIncidentBroadcastOptions,
  ): Promise<void>;
  async broadcastSightingOrIncident(
    eventName: 'sighting:created' | 'incident:created' | 'incident:updated' | 'incident:verified',
    payload: SightingCreatedPayload | IncidentEventPayload,
    options?: SightingIncidentBroadcastOptions,
  ): Promise<void> {
    const staffRooms: string[] = [roomName.division(payload.divisionId)];
    if (payload.incidentId) {
      staffRooms.push(roomName.incident(payload.incidentId));
    }

    const staffPayload = {
      ...payload,
      location: {
        latitude: payload.location.latitude,
        longitude: payload.location.longitude,
        isApproximate: payload.location.isApproximate ?? false,
        ...(payload.location.fuzzRadiusMeters !== undefined
          ? { fuzzRadiusMeters: payload.location.fuzzRadiusMeters }
          : {}),
      },
    };

    if (options?.includePublic === false) {
      if (eventName === 'sighting:created') {
        await this.emitToRooms(staffRooms, eventName, staffPayload as SightingCreatedPayload, options);
      } else {
        await this.emitToRooms(staffRooms, eventName, staffPayload as IncidentEventPayload, options);
      }
      return;
    }

    const fuzzRadiusMeters = options?.fuzzRadiusMeters ?? this.publicFuzzRadiusMeters;
    const seedKey =
      payload.incidentId ??
      ('sightingId' in payload ? payload.sightingId : payload.eventId);

    const fuzzedPoint = fuzzGeoPoint(
      {
        latitude: payload.location.latitude,
        longitude: payload.location.longitude,
      },
      fuzzRadiusMeters,
      seedKey,
    );

    const publicRooms: string[] = [publicDivisionRoom(payload.divisionId)];
    if (payload.incidentId) {
      publicRooms.push(publicIncidentRoom(payload.incidentId));
    }

    const publicPayload = {
      ...payload,
      location: {
        latitude: fuzzedPoint.latitude,
        longitude: fuzzedPoint.longitude,
        isApproximate: true,
        fuzzRadiusMeters,
      },
    };

    const publicOptions: BroadcastOptions = {
      actorUserId: options?.actorUserId,
      persistAudit: false,
    };

    if (eventName === 'sighting:created') {
      await Promise.all([
        this.emitToRooms(staffRooms, eventName, staffPayload as SightingCreatedPayload, options),
        this.emitToRooms(
          publicRooms,
          eventName,
          publicPayload as SightingCreatedPayload,
          publicOptions,
        ),
      ]);
    } else {
      await Promise.all([
        this.emitToRooms(staffRooms, eventName, staffPayload as IncidentEventPayload, options),
        this.emitToRooms(
          publicRooms,
          eventName,
          publicPayload as IncidentEventPayload,
          publicOptions,
        ),
      ]);
    }
  }

  /**
   * Broadcasts an incident cluster update strictly to division staff.
   */
  async broadcastIncidentClusterUpdated(
    payload: IncidentClusterUpdatedPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    await this.emitToRoom(
      roomName.division(payload.divisionId),
      'incident:cluster:updated',
      payload,
      options,
    );
  }

  /**
   * Broadcasts private responder GPS telemetry strictly to `division:{id}` and
   * `responder:{id}`. Never emitted to citizen-accessible `:public` rooms.
   */
  async broadcastResponderLocation(
    payload: ResponderLocationBroadcastPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    await this.emitToRooms(
      [roomName.division(payload.divisionId), roomName.responder(payload.responderId)],
      'responder:location:broadcast',
      payload,
      { persistAudit: false, ...options },
    );
  }

  /**
   * Broadcasts responder online/offline/duty status changes strictly to staff rooms.
   */
  async broadcastResponderStatusChanged(
    payload: ResponderStatusChangedPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    await this.emitToRooms(
      [roomName.division(payload.divisionId), roomName.responder(payload.responderId)],
      'responder:status:changed',
      payload,
      options,
    );
  }

  /**
   * Broadcasts assignment lifecycle updates to division officers, the assigned responder,
   * and staff subscribed to the incident room.
   */
  async broadcastAssignment(
    eventName: 'assignment:created' | 'assignment:updated',
    payload: AssignmentEventPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    await this.emitToRooms(
      [
        roomName.division(payload.divisionId),
        roomName.responder(payload.responderId),
        roomName.incident(payload.incidentId),
      ],
      eventName,
      payload,
      options,
    );
  }

  /**
   * Broadcasts AI dispatch recommendation plans strictly to division officers/staff
   * and the incident room (officer-in-the-loop approval required).
   */
  async broadcastAiPlan(
    eventName: 'ai:plan:generated' | 'ai:plan:revised',
    payload: AiPlanEventPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    await this.emitToRooms(
      [roomName.division(payload.divisionId), roomName.incident(payload.incidentId)],
      eventName,
      payload,
      options,
    );
  }

  /**
   * Broadcasts an officer-approved public alert to both staff and citizen `:public` rooms.
   */
  async broadcastAlertPublished(
    payload: AlertPublishedPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    const rooms: string[] = [
      roomName.division(payload.divisionId),
      publicDivisionRoom(payload.divisionId),
    ];
    if (payload.incidentId) {
      rooms.push(roomName.incident(payload.incidentId), publicIncidentRoom(payload.incidentId));
    }
    await this.emitToRooms(rooms, 'alert:published', payload, options);
  }

  /**
   * Broadcasts a notification to the targeted user room and/or private division room.
   */
  async broadcastNotification(
    payload: NotificationNewPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    const rooms: string[] = [];
    if (payload.recipientUserId) {
      rooms.push(roomName.user(payload.recipientUserId));
    }
    if (payload.divisionId) {
      rooms.push(roomName.division(payload.divisionId));
    }
    await this.emitToRooms(rooms, 'notification:new', payload, options);
  }

  /**
   * Broadcasts geofence enter/exit transitions strictly to division staff and the
   * entity's staff room.
   */
  async broadcastGeofenceTransition(
    payload: GeofenceTransitionPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    const rooms: string[] = [roomName.division(payload.divisionId)];
    if (payload.entityType === 'responder') {
      rooms.push(roomName.responder(payload.entityId));
    } else if (payload.entityType === 'incident') {
      rooms.push(roomName.incident(payload.entityId));
    }
    await this.emitToRooms(rooms, 'geofence:transition', payload, options);
  }

  /**
   * Broadcasts operational road obstructions strictly to division staff and incident rooms.
   */
  async broadcastRouteObstruction(
    payload: RouteObstructionBroadcastPayload,
    options?: BroadcastOptions,
  ): Promise<void> {
    const rooms: string[] = [roomName.division(payload.divisionId)];
    if (payload.incidentId) {
      rooms.push(roomName.incident(payload.incidentId));
    }
    await this.emitToRooms(rooms, 'route:obstruction:broadcast', payload, options);
  }
}
