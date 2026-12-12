import { z } from "zod";
import { NonEmptyIdSchema, NonEmptyTextSchema } from "@/lib/commander/schemas/shared";

export const CorrelationStatusSchema = z.enum([
  "possible_match",
  "strong_candidate_match",
  "insufficient_evidence",
  "unrelated_reports",
]);
export type CorrelationStatus = z.infer<typeof CorrelationStatusSchema>;

export const CorrelationReviewStatusSchema = z.enum([
  "PENDING_REVIEW",
  "CONFIRMED_MATCH",
  "REJECTED_MATCH",
]);
export type CorrelationReviewStatus = z.infer<typeof CorrelationReviewStatusSchema>;

export const CorrelationSightingReportSchema = z.object({
  reportId: NonEmptyIdSchema,
  incidentId: z.string().trim().min(1).optional(),
  divisionId: z.string().trim().min(1).default("div-default"),
  reporterUserId: z.string().trim().min(1).optional(),
  description: NonEmptyTextSchema,
  category: z
    .enum([
      "elephant_sighting",
      "crop_damage",
      "property_damage",
      "corridor_crossing",
      "road_blockage",
      "human_encounter",
      "no_incident_reported",
      "unrelated",
    ])
    .default("elephant_sighting"),
  status: z.string().trim().default("SUBMITTED"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  gpsAccuracyMeters: z.number().positive().max(20_000).optional(),
  observedAt: z.string().datetime({ offset: true }),
  elephantCount: z.number().int().min(0).max(500).nullable().optional(),
  movementDirection: z.string().trim().nullable().optional(),
  environmentSummary: z.string().trim().optional(),
  imagePerceptualHash: z.string().trim().optional(),
});
export type CorrelationSightingReport = z.infer<
  typeof CorrelationSightingReportSchema
>;

export const SpatialTemporalCorrelationInputSchema = z.object({
  targetReport: CorrelationSightingReportSchema,
  candidateReports: z.array(CorrelationSightingReportSchema).max(50).default([]),
  radiusMeters: z.number().positive().max(50_000).default(3_000),
  timeWindowMinutes: z.number().int().positive().max(1_440).default(120),
  maxGpsUncertaintyBonusMeters: z.number().min(0).max(2_000).default(500),
  persistDecision: z.boolean().default(true),
});
export type SpatialTemporalCorrelationInput = z.infer<
  typeof SpatialTemporalCorrelationInputSchema
>;

export const CorrelationModelOutputSchema = z.object({
  candidateIncidentId: z.string().trim().min(1).nullable(),
  relatedReportIds: z.array(NonEmptyIdSchema),
  correlationStatus: CorrelationStatusSchema,
  supportingSignals: z.array(NonEmptyTextSchema),
  contradictorySignals: z.array(NonEmptyTextSchema),
  uncertainties: z.array(NonEmptyTextSchema),
  explanation: NonEmptyTextSchema,
  requiresOfficerReview: z.literal(true).default(true),
});
export type CorrelationModelOutput = z.infer<
  typeof CorrelationModelOutputSchema
>;

export interface CorrelationDecisionRecord extends CorrelationModelOutput {
  correlationId: string;
  requestId: string;
  targetReportId: string;
  divisionId: string;
  autoMerged: false;
  reviewStatus: CorrelationReviewStatus;
  reviewedByOfficerId?: string;
  reviewNotes?: string;
  reviewedAt?: string;
  modelName: string;
  createdAt: string;
}

export const CorrelationReviewDecisionSchema = z.object({
  correlationId: NonEmptyIdSchema,
  decision: z.enum(["CONFIRMED_MATCH", "REJECTED_MATCH"]),
  reviewNotes: z.string().trim().max(1000).optional(),
});
export type CorrelationReviewDecisionInput = z.infer<
  typeof CorrelationReviewDecisionSchema
>;

