import { z } from 'zod';

// -----------------------------------------------------------------------------
// Room Naming & Server-Side Authorization Types
// -----------------------------------------------------------------------------

export type RoomKind = 'division' | 'incident' | 'responder' | 'user';

export const roomName = {
  division: (divisionId: string) => `division:${divisionId}` as const,
  incident: (incidentId: string) => `incident:${incidentId}` as const,
  responder: (responderId: string) => `responder:${responderId}` as const,
  user: (userId: string) => `user:${userId}` as const,
};

export const roomSubscribePayloadSchema = z.object({
  roomKind: z.enum(['division', 'incident', 'responder', 'user']),
  targetId: z.string().min(1).max(128),
});

export const eventsRecoverPayloadSchema = z.object({
  room: z.string().min(3).max(160),
  sinceTimestamp: z.string().datetime({ offset: true }).optional(),
  lastEventId: z.string().min(1).max(128).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

// -----------------------------------------------------------------------------
// Standard Envelope & Acknowledgements
// -----------------------------------------------------------------------------

export const eventEnvelopeSchema = z.object({
  eventId: z.string().min(8).max(128),
  timestamp: z.string().datetime({ offset: true }),
  correlationId: z.string().min(1).max(128).optional(),
});

export interface AckSuccess<T = unknown> {
  ok: true;
  eventId: string;
  serverTimestamp: string;
  deduplicated?: boolean;
  data?: T;
}

export interface AckFailure {
  ok: false;
  eventId?: string;
  serverTimestamp: string;
  errorCode:
    | 'VALIDATION_ERROR'
    | 'UNAUTHORIZED'
    | 'FORBIDDEN'
    | 'RATE_LIMITED'
    | 'STALE_OR_OUT_OF_ORDER'
    | 'TRACKING_NOT_PERMITTED'
    | 'INACCURATE_GPS'
    | 'INTERNAL_ERROR';
  message: string;
  retryable?: boolean;
}

export type AckResponse<T = unknown> = AckSuccess<T> | AckFailure;

// -----------------------------------------------------------------------------
// Client -> Server Event Schemas
// Note: userId / role / divisionId are NEVER accepted as trusted input from client.
// They are always derived from the verified socket session.
// -----------------------------------------------------------------------------

export const finiteLatSchema = z.number().finite().min(-90).max(90);
export const finiteLngSchema = z.number().finite().min(-180).max(180);

export const responderLocationUpdateSchema = eventEnvelopeSchema.extend({
  responderId: z.string().min(1).max(128).optional(),
  latitude: finiteLatSchema,
  longitude: finiteLngSchema,
  accuracyMeters: z.number().finite().positive().max(10000),
  recordedAt: z.string().datetime({ offset: true }),
  assignmentId: z.string().min(1).max(128).optional(),
  trackingStatus: z.enum(['active', 'paused', 'arriving']),
  speedMps: z.number().finite().min(0).max(100).optional(),
  headingDeg: z.number().finite().min(0).max(360).optional(),
});
export type ResponderLocationUpdateInput = z.infer<typeof responderLocationUpdateSchema>;

export const responderOperationalStatusSchema = z.enum([
  'available',
  'dispatched',
  'on_scene',
  'unavailable',
  'offline',
]);
export type ResponderOperationalStatus = z.infer<typeof responderOperationalStatusSchema>;

export const responderStatusUpdateSchema = eventEnvelopeSchema.extend({
  responderId: z.string().min(1).max(128).optional(),
  status: responderOperationalStatusSchema,
  activeDuty: z.boolean().optional(),
  trackingConsent: z.boolean().optional(),
  reason: z.string().max(300).optional(),
});
export type ResponderStatusUpdateInput = z.infer<typeof responderStatusUpdateSchema>;

export const assignmentAcceptedSchema = eventEnvelopeSchema.extend({
  assignmentId: z.string().min(1).max(128),
  incidentId: z.string().min(1).max(128),
  estimatedArrivalMinutes: z.number().finite().positive().max(1440).optional(),
});

export const assignmentRejectedSchema = eventEnvelopeSchema.extend({
  assignmentId: z.string().min(1).max(128),
  incidentId: z.string().min(1).max(128),
  reason: z.string().min(3).max(500),
});

export const responderArrivedSchema = eventEnvelopeSchema.extend({
  assignmentId: z.string().min(1).max(128),
  incidentId: z.string().min(1).max(128),
  latitude: finiteLatSchema,
  longitude: finiteLngSchema,
  accuracyMeters: z.number().finite().positive().max(1000),
});

export const routeObstructionReportedSchema = eventEnvelopeSchema.extend({
  incidentId: z.string().min(1).max(128).optional(),
  assignmentId: z.string().min(1).max(128).optional(),
  latitude: finiteLatSchema,
  longitude: finiteLngSchema,
  radiusMeters: z.number().finite().positive().max(5000).default(250),
  severity: z.enum(['low', 'medium', 'high', 'blocking']).default('high'),
  description: z.string().min(3).max(500),
});
export type RouteObstructionReportedInput = z.infer<typeof routeObstructionReportedSchema>;

// -----------------------------------------------------------------------------
// Server -> Client Event Payloads
// -----------------------------------------------------------------------------

export interface SightingCreatedPayload {
  eventId: string;
  timestamp: string;
  sightingId: string;
  incidentId?: string;
  divisionId: string;
  /** Exact coordinates for officers/responders; coarsened/omitted for public citizen broadcasts. */
  location: {
    latitude: number;
    longitude: number;
    isApproximate: boolean;
    fuzzRadiusMeters?: number;
  };
  verificationStatus: 'unverified' | 'pending_review' | 'verified' | 'rejected';
  summary: string;
}

export interface IncidentEventPayload {
  eventId: string;
  timestamp: string;
  incidentId: string;
  divisionId: string;
  status: 'reported' | 'verified' | 'assigned' | 'in_progress' | 'resolved' | 'false_alarm';
  verificationStatus: 'unverified' | 'pending_review' | 'verified' | 'rejected';
  severity: 'low' | 'medium' | 'high' | 'critical';
  location: {
    latitude: number;
    longitude: number;
    isApproximate: boolean;
    fuzzRadiusMeters?: number;
  };
  nearbyVillageNames?: string[];
  clusterId?: string;
}

export interface IncidentClusterUpdatedPayload {
  eventId: string;
  timestamp: string;
  clusterId: string;
  divisionId: string;
  status: 'advisory' | 'corroborated' | 'resolved';
  centroid: { latitude: number; longitude: number };
  radiusMeters: number;
  incidentCount: number;
  verifiedCount: number;
  incidentIds: string[];
  advisoryNote: string;
}

export interface ResponderLocationBroadcastPayload {
  eventId: string;
  timestamp: string;
  responderId: string;
  divisionId: string;
  assignmentId?: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  speedMps?: number;
  headingDeg?: number;
  recordedAt: string;
  trackingStatus: 'active' | 'paused' | 'arriving';
  isStale: boolean;
}

export interface ResponderStatusChangedPayload {
  eventId: string;
  timestamp: string;
  responderId: string;
  divisionId: string;
  previousStatus?: ResponderOperationalStatus;
  status: ResponderOperationalStatus;
  isOnline: boolean;
  lastSeenAt: string;
  reason?: string;
}

export interface AssignmentEventPayload {
  eventId: string;
  timestamp: string;
  assignmentId: string;
  incidentId: string;
  responderId: string;
  divisionId: string;
  status: 'pending_approval' | 'assigned' | 'accepted' | 'rejected' | 'arrived' | 'reassigned' | 'completed';
  approvedByOfficerId?: string;
  reason?: string;
}

export interface AiPlanEventPayload {
  eventId: string;
  timestamp: string;
  planId: string;
  incidentId: string;
  divisionId: string;
  requiresOfficerApproval: true;
  triggerReason: string;
  recommendedCandidates: Array<{
    responderId: string;
    teamName: string;
    suitabilityScore: number;
    distanceMeters: number;
    estimatedTravelMinutes: number;
    isStraightLineApprox: boolean;
    reasons: string[];
  }>;
}

export interface AlertPublishedPayload {
  eventId: string;
  timestamp: string;
  alertId: string;
  divisionId: string;
  incidentId?: string;
  severity: 'advisory' | 'warning' | 'urgent';
  title: string;
  message: string;
  targetVillageIds: string[];
  approvedByOfficerId: string;
}

export interface NotificationNewPayload {
  eventId: string;
  timestamp: string;
  notificationId: string;
  recipientUserId?: string;
  divisionId?: string;
  category:
    | 'incident'
    | 'assignment'
    | 'geofence'
    | 'obstruction'
    | 'reassessment'
    | 'stale_gps'
    | 'alert'
    | 'system';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}

export interface GeofenceTransitionPayload {
  eventId: string;
  timestamp: string;
  geofenceId: string;
  geofenceName: string;
  zoneType: 'village_buffer' | 'elephant_corridor' | 'incident_perimeter' | 'restricted_forest' | 'alert_zone';
  divisionId: string;
  entityType: 'responder' | 'incident';
  entityId: string;
  transition: 'enter' | 'exit';
  latitude: number;
  longitude: number;
  advisoryOnly: boolean;
}

export interface RouteObstructionBroadcastPayload {
  eventId: string;
  timestamp: string;
  obstructionId: string;
  divisionId: string;
  incidentId?: string;
  assignmentId?: string;
  reportedByResponderId?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  severity: 'low' | 'medium' | 'high' | 'blocking';
  description: string;
}

export const CLIENT_TO_SERVER_EVENTS = [
  'responder:location:update',
  'responder:status:update',
  'assignment:accepted',
  'assignment:rejected',
  'responder:arrived',
  'route:obstruction:reported',
  'room:subscribe',
  'room:unsubscribe',
  'events:recover',
] as const;

export const SERVER_TO_CLIENT_EVENTS = [
  'sighting:created',
  'incident:created',
  'incident:updated',
  'incident:verified',
  'incident:cluster:updated',
  'responder:location:broadcast',
  'responder:status:changed',
  'assignment:created',
  'assignment:updated',
  'ai:plan:generated',
  'ai:plan:revised',
  'alert:published',
  'notification:new',
  'geofence:transition',
  'route:obstruction:broadcast',
] as const;
