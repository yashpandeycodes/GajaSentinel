import type { ResponderOperationalStatus } from './events.contract';

export interface ResponderPresenceState {
  responderId: string;
  userId: string;
  divisionId: string;
  isOnline: boolean;
  status: ResponderOperationalStatus;
  lastSeenAt: string;
  socketCount: number;
}

export interface CachedResponderLocation {
  responderId: string;
  divisionId: string;
  assignmentId?: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  speedMps?: number;
  headingDeg?: number;
  recordedAt: string;
  receivedAt: string;
  trackingStatus: 'active' | 'paused' | 'arriving';
  lastPersistedAt?: string;
  lastPersistedLat?: number;
  lastPersistedLng?: number;
  lastBroadcastAt?: string;
  lastGeofenceCheckLat?: number;
  lastGeofenceCheckLng?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export interface BufferedDomainEvent {
  eventId: string;
  eventName: string;
  room: string;
  timestamp: string;
  payload: unknown;
}

export interface RedisHealthStatus {
  connected: boolean;
  status: string;
  degraded: boolean;
  lastError?: string;
}

/**
 * Operational state contract backed by Redis in production/staging
 * (with graceful degradation if Redis is temporarily unreachable).
 */
export interface OperationalStateStore {
  getHealth(): Promise<RedisHealthStatus>;

  // Presence & Online/Offline Tracking
  markSocketConnected(params: {
    responderId: string;
    userId: string;
    divisionId: string;
    socketId: string;
    status?: ResponderOperationalStatus;
  }): Promise<ResponderPresenceState>;
  markSocketDisconnected(params: {
    responderId: string;
    socketId: string;
  }): Promise<ResponderPresenceState | null>;
  refreshPresence(responderId: string, status?: ResponderOperationalStatus): Promise<void>;
  getPresence(responderId: string): Promise<ResponderPresenceState | null>;
  listDivisionPresence(divisionId: string): Promise<ResponderPresenceState[]>;

  // Latest Responder GPS Cache (ephemeral state with TTL)
  setLatestLocation(location: CachedResponderLocation): Promise<void>;
  getLatestLocation(responderId: string): Promise<CachedResponderLocation | null>;
  listLatestLocationsForDivision(divisionId: string): Promise<CachedResponderLocation[]>;

  // Event Deduplication
  claimEventId(eventId: string, ttlSeconds?: number): Promise<boolean>;

  // Rate Limiting
  consumeRateLimit(scope: string, identifier: string, limit: number, windowMs: number): Promise<RateLimitResult>;

  // Geofence Transition Deduplication State
  getGeofenceMembership(entityKey: string, geofenceId: string): Promise<boolean | null>;
  setGeofenceMembership(entityKey: string, geofenceId: string, isInside: boolean, ttlSeconds?: number): Promise<void>;

  // Missed-Event Recovery Buffer per Room
  appendRecoveryEvent(event: BufferedDomainEvent): Promise<void>;
  getRecoveryEvents(room: string, options?: { sinceTimestamp?: string; lastEventId?: string; limit?: number }): Promise<BufferedDomainEvent[]>;
}
