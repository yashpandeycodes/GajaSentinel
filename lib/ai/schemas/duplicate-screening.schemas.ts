import { z } from "zod";
import { NonEmptyIdSchema, NonEmptyTextSchema } from "@/lib/commander/schemas/shared";

export const DuplicateTypeSchema = z.enum([
  "EXACT_IMAGE",
  "NEAR_DUPLICATE_IMAGE",
  "REUSED_OLD_PHOTOGRAPH",
  "EXACT_AUDIO",
  "NEAR_DUPLICATE_AUDIO",
  "METADATA_PROXIMITY_SUBMISSION",
  "INCONCLUSIVE_SIMILARITY",
  "NONE",
]);
export type DuplicateType = z.infer<typeof DuplicateTypeSchema>;

export const DuplicateReviewStatusSchema = z.enum([
  "PENDING_REVIEW",
  "CONFIRMED_DUPLICATE",
  "CONFIRMED_SEPARATE",
  "LEGITIMATE_INDEPENDENT_OBSERVATION",
]);
export type DuplicateReviewStatus = z.infer<typeof DuplicateReviewStatusSchema>;

export const HybridEvidenceCandidateSchema = z.object({
  evidenceId: NonEmptyIdSchema,
  mediaKind: z.enum(["image", "audio", "metadata_only"]).default("image"),
  reportId: z.string().trim().min(1).optional(),
  incidentId: z.string().trim().min(1).optional(),
  reporterUserId: z.string().trim().min(1).optional(),
  sha256: z.string().trim().optional(),
  perceptualHash: z.string().trim().optional(),
  perceptualMethod: z.enum(["dhash64-png", "simhash64"]).optional(),
  audioFingerprint: z.string().trim().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  observedAt: z.string().datetime({ offset: true }).optional(),
  uploadedAt: z.string().datetime({ offset: true }).optional(),
  visualContextSummary: z.string().trim().max(1000).optional(),
  audioTranscript: z.string().trim().max(2000).optional(),
});
export type HybridEvidenceCandidateInput = z.infer<
  typeof HybridEvidenceCandidateSchema
>;

export const HybridDuplicateScreeningInputSchema = z.object({
  target: HybridEvidenceCandidateSchema.extend({
    bytesBase64: z.string().trim().optional(),
  }),
  candidates: z.array(HybridEvidenceCandidateSchema).max(100).optional(),
  persistResult: z.boolean().default(true),
  enableGeminiComparison: z.boolean().default(true),
});
export type HybridDuplicateScreeningInput = z.infer<
  typeof HybridDuplicateScreeningInputSchema
>;

export const GeminiSemanticComparisonSchema = z.object({
  visuallyConsistentScene: z.boolean(),
  samePhotographLikely: z.boolean(),
  reasoning: NonEmptyTextSchema,
  supportingOnly: z.literal(true).default(true),
});

export interface HybridDuplicateMatchDetail {
  evidenceId: string;
  reportId?: string;
  incidentId?: string;
  matchType: DuplicateType;
  hammingDistance: number | null;
  similarityScore: number | null;
  geographicDistanceMeters: number | null;
  timeDifferenceSeconds: number | null;
  uploadTimeDifferenceSeconds: number | null;
  sameIncidentId: boolean;
  sameReporter: boolean;
  reasons: string[];
}

export interface HybridDuplicateScreeningOutput {
  screeningId: string;
  targetEvidenceId: string;
  reportId?: string;
  incidentId?: string;
  isPotentialDuplicate: boolean;
  duplicateType: DuplicateType;
  matchingEvidenceIds: string[];
  similarityScore: number | null;
  geographicDistance: number | null;
  timeDifference: number | null;
  explanation: string;
  requiresOfficerReview: boolean;
  autoRejected: false;
  geminiSupportingComparison?: {
    invoked: boolean;
    visuallyConsistentScene: boolean;
    samePhotographLikely: boolean;
    reasoning: string;
    supportingOnly: true;
  };
  matches: HybridDuplicateMatchDetail[];
  reviewStatus: DuplicateReviewStatus;
  reviewedByOfficerId?: string;
  reviewNotes?: string;
  reviewedAt?: string;
  screenedAt: string;
}

export const DuplicateReviewDecisionSchema = z.object({
  screeningId: NonEmptyIdSchema,
  decision: z.enum([
    "CONFIRMED_DUPLICATE",
    "CONFIRMED_SEPARATE",
    "LEGITIMATE_INDEPENDENT_OBSERVATION",
  ]),
  reviewNotes: z.string().trim().max(1000).optional(),
});
export type DuplicateReviewDecisionInput = z.infer<
  typeof DuplicateReviewDecisionSchema
>;

