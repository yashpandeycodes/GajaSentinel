import { z } from "zod";

/**
 * Shared priority / risk level schema used across events, incidents, and recommendations.
 */
export const PriorityLevelSchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

export type PriorityLevel = z.infer<typeof PriorityLevelSchema>;

/**
 * Trimmed non-empty string schema for identifiers and required labels.
 */
export const NonEmptyIdSchema = z.string().trim().min(1);

/**
 * Trimmed non-empty string schema for required text fields.
 */
export const NonEmptyTextSchema = z.string().trim().min(1);

export const CoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const IsoTimestampSchema = z.string().datetime({ offset: true });
