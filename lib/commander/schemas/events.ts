import { z } from "zod";
import {
  CoordinatesSchema,
  IsoTimestampSchema,
  NonEmptyIdSchema,
  NonEmptyTextSchema,
  PriorityLevelSchema,
} from "./shared";

/**
 * Supported Commander trigger event types.
 *
 * Note: Raw GPS telemetry updates are intentionally excluded and must never
 * be treated as Commander triggers.
 */
export const CommanderEventTypeSchema = z.enum([
  "INCIDENT_REPORTED",
  "SIGHTING_VERIFIED",
  "PATROL_STATUS_CHANGED",
  "ROUTE_OBSTRUCTED",
  "RISK_LEVEL_CHANGED",
]);

export type CommanderEventType = z.infer<typeof CommanderEventTypeSchema>;

const BaseEventFields = {
  eventId: NonEmptyIdSchema,
  timestamp: IsoTimestampSchema,
};

/**
 * INCIDENT_REPORTED indicates a report was submitted.
 * It does NOT imply the incident has been verified by a forest officer.
 */
export const IncidentReportedEventSchema = z.object({
  ...BaseEventFields,
  eventType: z.literal("INCIDENT_REPORTED"),
  incidentId: NonEmptyIdSchema,
  payload: z.object({
    reportedByRole: z.enum(["CITIZEN", "FIELD_SENSOR", "PATROL", "DISPATCH"]),
    location: CoordinatesSchema,
    summary: NonEmptyTextSchema,
    isVerified: z.literal(false).default(false),
  }),
});

/**
 * SIGHTING_VERIFIED indicates an authorized human forest officer verified the sighting.
 */
export const SightingVerifiedEventSchema = z.object({
  ...BaseEventFields,
  eventType: z.literal("SIGHTING_VERIFIED"),
  incidentId: NonEmptyIdSchema,
  payload: z.object({
    sightingId: NonEmptyIdSchema,
    verifiedByOfficerId: NonEmptyIdSchema,
    location: CoordinatesSchema,
    herdSizeEstimate: z.number().int().positive().optional(),
    notes: z.string().optional(),
  }),
});

export const PatrolStatusChangedEventSchema = z.object({
  ...BaseEventFields,
  eventType: z.literal("PATROL_STATUS_CHANGED"),
  incidentId: NonEmptyIdSchema.optional(),
  payload: z.object({
    teamId: NonEmptyIdSchema,
    previousStatus: z.enum([
      "AVAILABLE",
      "EN_ROUTE",
      "ON_SCENE",
      "OFF_DUTY",
      "UNAVAILABLE",
    ]),
    newStatus: z.enum([
      "AVAILABLE",
      "EN_ROUTE",
      "ON_SCENE",
      "OFF_DUTY",
      "UNAVAILABLE",
    ]),
    reason: z.string().optional(),
  }),
});

export const RouteObstructedEventSchema = z.object({
  ...BaseEventFields,
  eventType: z.literal("ROUTE_OBSTRUCTED"),
  incidentId: NonEmptyIdSchema.optional(),
  payload: z.object({
    routeId: NonEmptyIdSchema,
    obstructionId: NonEmptyIdSchema,
    severity: z.enum(["MINOR", "MAJOR", "IMPASSABLE"]),
    reason: NonEmptyTextSchema,
    location: CoordinatesSchema.optional(),
  }),
});

export const RiskLevelChangedEventSchema = z.object({
  ...BaseEventFields,
  eventType: z.literal("RISK_LEVEL_CHANGED"),
  incidentId: NonEmptyIdSchema,
  payload: z.object({
    previousRiskLevel: PriorityLevelSchema,
    newRiskLevel: PriorityLevelSchema,
    reason: NonEmptyTextSchema,
    assessedByOfficerId: NonEmptyIdSchema.optional(),
  }),
});

export const CommanderEventSchema = z.discriminatedUnion("eventType", [
  IncidentReportedEventSchema,
  SightingVerifiedEventSchema,
  PatrolStatusChangedEventSchema,
  RouteObstructedEventSchema,
  RiskLevelChangedEventSchema,
]);

export type IncidentReportedEvent = z.infer<typeof IncidentReportedEventSchema>;
export type SightingVerifiedEvent = z.infer<typeof SightingVerifiedEventSchema>;
export type PatrolStatusChangedEvent = z.infer<
  typeof PatrolStatusChangedEventSchema
>;
export type RouteObstructedEvent = z.infer<typeof RouteObstructedEventSchema>;
export type RiskLevelChangedEvent = z.infer<typeof RiskLevelChangedEventSchema>;
export type CommanderEvent = z.infer<typeof CommanderEventSchema>;
