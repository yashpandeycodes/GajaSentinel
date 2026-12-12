import type { AuthenticatedUser } from '../contracts/auth.contract';
import { roomName, type RoomKind } from '../contracts/events.contract';

const RESPONDER_ONLY_EVENTS = new Set<string>([
  'responder:location:update',
  'responder:status:update',
  'assignment:accepted',
  'assignment:rejected',
  'responder:arrived',
]);

const OPERATIONAL_SUBSCRIPTION_EVENTS = new Set<string>([
  'room:subscribe',
  'room:unsubscribe',
  'events:recover',
]);

export interface RoomAuthorizationContext {
  incidentDivisionId?: string;
  responderDivisionId?: string;
}

export interface RoomAuthorizationResult {
  allowed: boolean;
  reason?: string;
}

export interface RoomRecoveryAuthorizationResult {
  allowed: boolean;
  effectiveRoom?: string;
  reason?: string;
}

export interface ParsedRoomName {
  roomKind: RoomKind;
  targetId: string;
  isPublic: boolean;
}

/**
 * Public citizen-safe division room.
 *
 * Citizens ONLY join `division:{divisionId}:public`, where they receive public
 * `alert:published` notices and coarsened/fuzzed `sighting:created` / `incident:*`
 * events. The private `division:{divisionId}` room is strictly restricted to
 * `'officer' | 'responder' | 'admin'` so citizens never receive private responder
 * GPS coordinates or officer-only telemetry.
 */
export function publicDivisionRoom(divisionId: string): `division:${string}:public` {
  return `division:${divisionId}:public`;
}

/**
 * Public citizen-safe incident room for coarsened/fuzzed incident updates and
 * public alerts linked to that incident.
 */
export function publicIncidentRoom(incidentId: string): `incident:${string}:public` {
  return `incident:${incidentId}:public`;
}

/**
 * Computes the default Socket.IO rooms assigned to an authenticated session on connect.
 *
 * Room isolation policy:
 * - Every authenticated user joins `user:{userId}`.
 * - Officers, responders, and admins join private `division:{divisionId}`.
 * - Citizens NEVER join private `division:{divisionId}` or `responder:{responderId}`;
 *   instead they join `division:{divisionId}:public` for public alerts and fuzzed incidents.
 * - Non-citizen users linked to a `responderId` join `responder:{responderId}`.
 */
export function getDefaultRoomsForUser(user: AuthenticatedUser): string[] {
  const rooms: string[] = [roomName.user(user.userId)];

  if (user.role === 'citizen') {
    rooms.push(publicDivisionRoom(user.divisionId));
  } else {
    rooms.push(roomName.division(user.divisionId));
    if (user.responderId) {
      rooms.push(roomName.responder(user.responderId));
    }
  }

  return Array.from(new Set(rooms));
}

/**
 * Resolves the concrete Socket.IO room name for an authorized room subscription.
 * Citizens subscribing to an incident are placed in `incident:{id}:public` so they
 * only ever receive citizen-safe fuzzed payloads.
 */
export function resolveRoomNameForUser(
  user: AuthenticatedUser,
  roomKind: RoomKind,
  targetId: string,
): string {
  switch (roomKind) {
    case 'user':
      return roomName.user(targetId);
    case 'responder':
      return roomName.responder(targetId);
    case 'division':
      return user.role === 'citizen' ? publicDivisionRoom(targetId) : roomName.division(targetId);
    case 'incident':
      return user.role === 'citizen' ? publicIncidentRoom(targetId) : roomName.incident(targetId);
  }
}

/**
 * Parses a Socket.IO room string into its kind, target identifier, and public flag.
 */
export function parseRoomName(room: string): ParsedRoomName | null {
  if (!room || typeof room !== 'string') return null;

  if (room.endsWith(':public')) {
    const base = room.slice(0, -':public'.length);
    const sepIndex = base.indexOf(':');
    if (sepIndex <= 0) return null;
    const prefix = base.slice(0, sepIndex);
    const targetId = base.slice(sepIndex + 1);
    if (!targetId) return null;
    if (prefix === 'division' || prefix === 'incident') {
      return { roomKind: prefix, targetId, isPublic: true };
    }
    return null;
  }

  const sepIndex = room.indexOf(':');
  if (sepIndex <= 0) return null;
  const prefix = room.slice(0, sepIndex);
  const targetId = room.slice(sepIndex + 1);
  if (!targetId) return null;

  if (prefix === 'division' || prefix === 'incident' || prefix === 'responder' || prefix === 'user') {
    return { roomKind: prefix, targetId, isPublic: false };
  }

  return null;
}

/**
 * Authorizes whether an authenticated user may join a requested room.
 */
export function canJoinRoom(
  user: AuthenticatedUser,
  roomKind: RoomKind,
  targetId: string,
  context?: RoomAuthorizationContext,
): RoomAuthorizationResult {
  if (!targetId || targetId.trim().length === 0) {
    return { allowed: false, reason: 'Target room identifier must not be empty.' };
  }

  switch (roomKind) {
    case 'user': {
      if (user.role === 'admin' || user.userId === targetId) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: 'Users may only subscribe to their own user room.',
      };
    }

    case 'responder': {
      if (user.role === 'citizen') {
        return {
          allowed: false,
          reason: 'Citizens are never permitted to access responder telemetry rooms.',
        };
      }
      if (user.role === 'admin') {
        return { allowed: true };
      }
      if (user.responderId && user.responderId === targetId) {
        return { allowed: true };
      }
      if (user.role === 'officer') {
        if (!context?.responderDivisionId) {
          return {
            allowed: false,
            reason: 'Responder division could not be verified.',
          };
        }
        if (context.responderDivisionId !== user.divisionId) {
          return {
            allowed: false,
            reason: 'Officers cannot access responder rooms outside their division.',
          };
        }
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: 'Responders may only subscribe to their own responder room.',
      };
    }

    case 'division': {
      if (user.role === 'citizen') {
        return {
          allowed: false,
          reason: 'Citizens cannot join private division telemetry rooms.',
        };
      }
      if (user.role === 'admin') {
        return { allowed: true };
      }
      if (targetId !== user.divisionId) {
        return {
          allowed: false,
          reason: 'Cross-division room access is forbidden.',
        };
      }
      return { allowed: true };
    }

    case 'incident': {
      if (user.role === 'admin') {
        return { allowed: true };
      }
      if (!context?.incidentDivisionId) {
        return {
          allowed: false,
          reason: 'Incident division could not be verified.',
        };
      }
      if (context.incidentDivisionId !== user.divisionId) {
        return {
          allowed: false,
          reason: 'Cross-division incident room access is forbidden.',
        };
      }
      return { allowed: true };
    }
  }
}

/**
 * Authorizes missed-event recovery for a given room string and resolves the
 * effective room name (ensuring citizens only recover from `:public` rooms).
 */
export function canRecoverRoom(
  user: AuthenticatedUser,
  room: string,
  context?: RoomAuthorizationContext,
): RoomRecoveryAuthorizationResult {
  const parsed = parseRoomName(room);
  if (!parsed) {
    return { allowed: false, reason: 'Invalid or unsupported room name format.' };
  }

  if (parsed.isPublic) {
    if (parsed.roomKind === 'division') {
      if (user.role !== 'admin' && parsed.targetId !== user.divisionId) {
        return { allowed: false, reason: 'Cross-division public room recovery is forbidden.' };
      }
      return { allowed: true, effectiveRoom: publicDivisionRoom(parsed.targetId) };
    }

    if (parsed.roomKind === 'incident') {
      const decision = canJoinRoom(user, 'incident', parsed.targetId, context);
      if (!decision.allowed) {
        return decision;
      }
      return { allowed: true, effectiveRoom: publicIncidentRoom(parsed.targetId) };
    }

    return { allowed: false, reason: 'Unsupported public room recovery target.' };
  }

  const decision = canJoinRoom(user, parsed.roomKind, parsed.targetId, context);
  if (!decision.allowed) {
    return decision;
  }

  return {
    allowed: true,
    effectiveRoom: resolveRoomNameForUser(user, parsed.roomKind, parsed.targetId),
  };
}

/**
 * Authorizes whether the authenticated user is allowed to emit a given
 * client-to-server Socket.IO event and guards against responder impersonation.
 */
export function canEmitClientEvent(
  user: AuthenticatedUser,
  eventName: string,
  payloadResponderId?: string,
): RoomAuthorizationResult {
  if (RESPONDER_ONLY_EVENTS.has(eventName)) {
    if (user.role !== 'responder' && user.role !== 'admin') {
      return {
        allowed: false,
        reason: `Role "${user.role}" is not permitted to emit "${eventName}".`,
      };
    }
    if (!user.responderId) {
      return {
        allowed: false,
        reason: 'Authenticated session is not linked to a registered responderId.',
      };
    }
    if (payloadResponderId !== undefined && payloadResponderId !== user.responderId) {
      return {
        allowed: false,
        reason: 'Payload responderId does not match authenticated session responderId.',
      };
    }
    return { allowed: true };
  }

  if (eventName === 'route:obstruction:reported') {
    if (user.role !== 'responder' && user.role !== 'officer' && user.role !== 'admin') {
      return {
        allowed: false,
        reason: `Role "${user.role}" is not permitted to report route obstructions.`,
      };
    }
    return { allowed: true };
  }

  if (OPERATIONAL_SUBSCRIPTION_EVENTS.has(eventName)) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: `Client event "${eventName}" is not authorized.`,
  };
}
