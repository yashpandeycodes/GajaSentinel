/**
 * Core domain types for the AI Forest Intelligence Commander.
 *
 * These types represent read-only operational context and domain primitives
 * independent of any database, UI, or AI provider implementation.
 */

import type { PriorityLevel } from "./schemas/shared";

export type { PriorityLevel };

export interface Coordinates {
  lat: number;
  lng: number;
}

export type IncidentVerificationStatus =
  | "UNVERIFIED_REPORT"
  | "OFFICER_VERIFIED"
  | "DISMISSED"
  | "RESOLVED";

export type PatrolAvailabilityStatus =
  | "AVAILABLE"
  | "EN_ROUTE"
  | "ON_SCENE"
  | "OFF_DUTY"
  | "UNAVAILABLE";

export type RoutePassabilityStatus = "CLEAR" | "RESTRICTED" | "OBSTRUCTED";

interface IncidentRecordBase {
  incidentId: string;
  title: string;
  description: string;
  priority: PriorityLevel;
  location: Coordinates;
  reportedAt: string;
  updatedAt: string;
}

export type IncidentRecord =
  | (IncidentRecordBase & {
      verificationStatus: "UNVERIFIED_REPORT";
      verifiedByOfficerId?: never;
      verifiedAt?: never;
    })
  | (IncidentRecordBase & {
      verificationStatus: "OFFICER_VERIFIED";
      verifiedByOfficerId: string;
      verifiedAt: string;
    })
  | (IncidentRecordBase & {
      verificationStatus: "DISMISSED" | "RESOLVED";
      verifiedByOfficerId?: string;
      verifiedAt?: string;
    });

interface SightingRecordBase {
  sightingId: string;
  incidentId?: string;
  location: Coordinates;
  herdSizeEstimate?: number;
  behaviorNotes?: string;
  observedAt: string;
  sourceType: "CITIZEN_REPORT" | "PATROL_OBSERVATION" | "SENSOR_TRIGGER";
}

export type SightingRecord =
  | (SightingRecordBase & {
      verifiedByOfficer: false;
      verifiedByOfficerId?: never;
    })
  | (SightingRecordBase & {
      verifiedByOfficer: true;
      verifiedByOfficerId: string;
    });

export interface VillageRecord {
  villageId: string;
  name: string;
  location: Coordinates;
  estimatedPopulation?: number;
  distanceKmFromIncident?: number;
  vulnerabilityNotes?: string;
}

export interface PatrolTeamRecord {
  teamId: string;
  callSign: string;
  status: PatrolAvailabilityStatus;
  memberCount: number;
  capabilities: string[];
  assignedIncidentId?: string;
}

export interface AuthorizedTeamLocation {
  teamId: string;
  location: Coordinates;
  recordedAt: string;
  headingDegrees?: number;
  authorizedForCommanderRead: true;
}

export interface RouteObstructionRecord {
  obstructionId: string;
  routeId: string;
  reason: string;
  severity: "MINOR" | "MAJOR" | "IMPASSABLE";
  reportedAt: string;
  location?: Coordinates;
}

export interface RouteRecord {
  routeId: string;
  name: string;
  origin: Coordinates;
  destination: Coordinates;
  estimatedTravelMinutes: number;
  distanceKm: number;
  passability: RoutePassabilityStatus;
  obstructions: RouteObstructionRecord[];
}

export interface IncidentTimelineEntry {
  entryId: string;
  incidentId: string;
  timestamp: string;
  category:
    | "REPORT"
    | "VERIFICATION"
    | "SIGHTING"
    | "PATROL"
    | "ROUTE"
    | "RECOMMENDATION"
    | "OFFICER_DECISION"
    | "ALERT";
  summary: string;
  actorId?: string;
  metadata?: Record<string, unknown>;
}
