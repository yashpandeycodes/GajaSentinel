import { z } from "zod";
import {
  IsoTimestampSchema,
  NonEmptyIdSchema,
  NonEmptyTextSchema,
  PriorityLevelSchema,
  type PriorityLevel,
} from "./shared";

export const ReviewStatusSchema = z.enum([
  "PENDING_REVIEW",
  "APPROVED",
  "REJECTED",
  "SUPERSEDED",
]);

export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const RecommendationPrioritySchema = PriorityLevelSchema;

export type RecommendationPriority = PriorityLevel;

export const AffectedSettlementSchema = z.object({
  villageId: NonEmptyIdSchema,
  name: NonEmptyTextSchema,
  distanceKm: z.number().nonnegative().optional(),
  exposureLevel: PriorityLevelSchema,
  exposureNotes: z.string().optional(),
});

export type AffectedSettlement = z.infer<typeof AffectedSettlementSchema>;

export const PatrolAssignmentProposalSchema = z.object({
  proposalId: NonEmptyIdSchema,
  teamId: NonEmptyIdSchema,
  callSign: NonEmptyTextSchema,
  recommendedRouteId: NonEmptyIdSchema.optional(),
  estimatedEtaMinutes: z.number().nonnegative().optional(),
  objective: NonEmptyTextSchema,
  rationale: NonEmptyTextSchema,
  requiresOfficerApproval: z.literal(true).default(true),
});

export type PatrolAssignmentProposal = z.infer<
  typeof PatrolAssignmentProposalSchema
>;

export const CommunityAlertDraftSchema = z.object({
  draftId: NonEmptyIdSchema,
  targetVillageIds: z.array(NonEmptyIdSchema).min(1),
  severity: PriorityLevelSchema,
  headline: NonEmptyTextSchema,
  messageBody: NonEmptyTextSchema,
  safetyInstructions: z.array(NonEmptyTextSchema),
  requiresOfficerApproval: z.literal(true).default(true),
});

export type CommunityAlertDraft = z.infer<typeof CommunityAlertDraftSchema>;

export const ResponseOptionSchema = z.object({
  optionId: NonEmptyIdSchema,
  title: NonEmptyTextSchema,
  description: NonEmptyTextSchema,
  tradeoffs: z.array(NonEmptyTextSchema),
  patrolProposals: z.array(PatrolAssignmentProposalSchema),
  alertDrafts: z.array(CommunityAlertDraftSchema),
  isRecommendedOption: z.boolean(),
});

export type ResponseOption = z.infer<typeof ResponseOptionSchema>;

export const EvidenceReferenceSchema = z.object({
  sourceType: z.enum([
    "INCIDENT",
    "SIGHTING",
    "VILLAGE",
    "PATROL",
    "ROUTE",
    "TIMELINE",
  ]),
  referenceId: NonEmptyIdSchema,
  summary: NonEmptyTextSchema,
});

export type EvidenceReference = z.infer<typeof EvidenceReferenceSchema>;

export const RecommendedActionSchema = z.object({
  actionId: NonEmptyIdSchema,
  actionType: z.enum([
    "VERIFY_INCIDENT",
    "DISPATCH_PATROL",
    "ISSUE_COMMUNITY_ALERT",
    "MONITOR_CORRIDOR",
    "REROUTE_PATROL",
  ]),
  description: NonEmptyTextSchema,
  requiresOfficerApproval: z.literal(true).default(true),
});

export type RecommendedAction = z.infer<typeof RecommendedActionSchema>;

const BaseRecommendationFields = {
  recommendationId: NonEmptyIdSchema,
  incidentId: NonEmptyIdSchema,
  triggeredByEventId: NonEmptyIdSchema,
  situationSummary: NonEmptyTextSchema,
  priority: PriorityLevelSchema,
  affectedSettlements: z.array(AffectedSettlementSchema),
  recommendedActions: z.array(RecommendedActionSchema),
  responseOptions: z.array(ResponseOptionSchema),
  reasoning: NonEmptyTextSchema,
  evidenceReferences: z.array(EvidenceReferenceSchema),
  createdAt: IsoTimestampSchema,
  supersedesRecommendationId: NonEmptyIdSchema.optional(),
  originatingOfficerDecisionId: NonEmptyIdSchema.optional(),
};

export const PendingReviewRecommendationSchema = z.object({
  ...BaseRecommendationFields,
  reviewStatus: z.literal("PENDING_REVIEW"),
  supersededByRecommendationId: z.never().optional(),
});

export const ApprovedRecommendationSchema = z.object({
  ...BaseRecommendationFields,
  reviewStatus: z.literal("APPROVED"),
  supersededByRecommendationId: z.never().optional(),
});

export const RejectedRecommendationSchema = z.object({
  ...BaseRecommendationFields,
  reviewStatus: z.literal("REJECTED"),
  supersededByRecommendationId: z.never().optional(),
});

export const SupersededRecommendationSchema = z.object({
  ...BaseRecommendationFields,
  reviewStatus: z.literal("SUPERSEDED"),
  supersededByRecommendationId: NonEmptyIdSchema,
});

/**
 * Structured Commander recommendation.
 * Recommendations are advisory only and never execute assignments or publish alerts.
 *
 * Discriminated on `reviewStatus` so compile-time TypeScript types enforce that
 * `supersededByRecommendationId` is required only when `reviewStatus === "SUPERSEDED"`.
 */
export const CommanderRecommendationSchema = z.discriminatedUnion(
  "reviewStatus",
  [
    PendingReviewRecommendationSchema,
    ApprovedRecommendationSchema,
    RejectedRecommendationSchema,
    SupersededRecommendationSchema,
  ],
);

export type PendingReviewRecommendation = z.infer<
  typeof PendingReviewRecommendationSchema
>;
export type ApprovedRecommendation = z.infer<
  typeof ApprovedRecommendationSchema
>;
export type RejectedRecommendation = z.infer<
  typeof RejectedRecommendationSchema
>;
export type SupersededRecommendation = z.infer<
  typeof SupersededRecommendationSchema
>;
export type CommanderRecommendation = z.infer<
  typeof CommanderRecommendationSchema
>;

/**
 * Structured modifications applied by an officer when choosing MODIFIED.
 * Modified proposals and alert drafts still require explicit officer approval.
 */
export const OfficerRecommendationModificationSchema = z
  .object({
    modificationSummary: NonEmptyTextSchema,
    priorityOverride: PriorityLevelSchema.optional(),
    patrolProposals: z.array(PatrolAssignmentProposalSchema).optional(),
    alertDrafts: z.array(CommunityAlertDraftSchema).optional(),
    affectedSettlementIdsOverride: z.array(NonEmptyIdSchema).optional(),
  })
  .refine(
    (mod) =>
      mod.priorityOverride !== undefined ||
      mod.patrolProposals !== undefined ||
      mod.alertDrafts !== undefined ||
      mod.affectedSettlementIdsOverride !== undefined,
    {
      message:
        "A MODIFIED decision must include at least one structured modification field.",
    },
  );

export type OfficerRecommendationModification = z.infer<
  typeof OfficerRecommendationModificationSchema
>;

const BaseOfficerDecisionFields = {
  decisionId: NonEmptyIdSchema,
  recommendationId: NonEmptyIdSchema,
  incidentId: NonEmptyIdSchema,
  officerId: NonEmptyIdSchema,
  notes: z.string().optional(),
  decidedAt: IsoTimestampSchema,
};

export const ApprovedOfficerDecisionSchema = z.object({
  ...BaseOfficerDecisionFields,
  decision: z.literal("APPROVED"),
  selectedOptionId: NonEmptyIdSchema.optional(),
});

export const RejectedOfficerDecisionSchema = z.object({
  ...BaseOfficerDecisionFields,
  decision: z.literal("REJECTED"),
  rejectionReason: NonEmptyTextSchema.optional(),
});

export const ModifiedOfficerDecisionSchema = z.object({
  ...BaseOfficerDecisionFields,
  decision: z.literal("MODIFIED"),
  selectedOptionId: NonEmptyIdSchema.optional(),
  revisedRecommendationId: NonEmptyIdSchema,
  modifications: OfficerRecommendationModificationSchema,
});

export const OfficerDecisionSchema = z.discriminatedUnion("decision", [
  ApprovedOfficerDecisionSchema,
  RejectedOfficerDecisionSchema,
  ModifiedOfficerDecisionSchema,
]);

export type ApprovedOfficerDecision = z.infer<
  typeof ApprovedOfficerDecisionSchema
>;
export type RejectedOfficerDecision = z.infer<
  typeof RejectedOfficerDecisionSchema
>;
export type ModifiedOfficerDecision = z.infer<
  typeof ModifiedOfficerDecisionSchema
>;
export type OfficerDecision = z.infer<typeof OfficerDecisionSchema>;
