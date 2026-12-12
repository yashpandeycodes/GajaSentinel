import { z } from "zod";
import { NonEmptyIdSchema, NonEmptyTextSchema } from "@/lib/commander/schemas/shared";
import type { PatrolCandidateScore } from "@/src/contracts/ai.contract";
import type { ToolAuditEntry } from "../tools/controlled-tool-registry";

export const FOREST_COMMANDER_PROMPT_VERSION = "forest-commander-v2.0.0";

export const CommanderPrioritySchema = z.enum([
  "low",
  "medium",
  "high",
  "critical",
]);
export type CommanderPriority = z.infer<typeof CommanderPrioritySchema>;

export const PlanApprovalStatusSchema = z.enum([
  "PENDING_REVIEW",
  "APPROVED",
  "REJECTED",
  "MODIFIED",
  "SUPERSEDED",
]);
export type PlanApprovalStatus = z.infer<typeof PlanApprovalStatusSchema>;

export const CommanderAffectedSettlementSchema = z.object({
  villageId: NonEmptyIdSchema,
  name: NonEmptyTextSchema,
  distanceMeters: z.number().nonnegative().optional(),
  exposureLevel: CommanderPrioritySchema,
  exposureNotes: z.string().optional(),
});

export const CommanderRecommendedTeamSchema = z.object({
  teamId: NonEmptyIdSchema,
  teamName: NonEmptyTextSchema.optional(),
  reason: NonEmptyTextSchema,
  routeSummary: NonEmptyTextSchema.optional(),
  estimatedEtaMinutes: z.number().nonnegative().optional(),
  isStraightLineApprox: z.boolean().optional(),
  suitabilityScore: z.number().min(0).max(100).optional(),
  supportingData: z.array(NonEmptyTextSchema),
});

export const CommunityAlertDraftCommanderSchema = z.object({
  language: z.enum(["or", "en", "or-en"]),
  headline: NonEmptyTextSchema.optional(),
  message: NonEmptyTextSchema,
  englishMessage: NonEmptyTextSchema.optional(),
  safetyInstructions: z.array(NonEmptyTextSchema).default([]),
  targetVillageIds: z.array(NonEmptyIdSchema).default([]),
  requiresOfficerApproval: z.literal(true).default(true),
});

export const ForestCommanderModelOutputSchema = z.object({
  situationSummary: NonEmptyTextSchema,
  priority: CommanderPrioritySchema,
  confirmedFacts: z.array(NonEmptyTextSchema),
  uncertainties: z.array(NonEmptyTextSchema),
  affectedSettlements: z.array(CommanderAffectedSettlementSchema),
  recommendedTeams: z.array(CommanderRecommendedTeamSchema),
  alternativeTeams: z
    .array(
      z.object({
        teamId: NonEmptyIdSchema,
        teamName: NonEmptyTextSchema.optional(),
        reason: NonEmptyTextSchema,
        estimatedEtaMinutes: z.number().nonnegative().optional(),
        suitabilityScore: z.number().min(0).max(100).optional(),
      }),
    )
    .default([]),
  alternativeActions: z.array(NonEmptyTextSchema),
  resourceConstraints: z.array(NonEmptyTextSchema).default([]),
  outstandingDecisions: z.array(NonEmptyTextSchema).default([]),
  unresolvedConcerns: z.array(NonEmptyTextSchema).default([]),
  suggestedOfficerActions: z.array(NonEmptyTextSchema).default([]),
  communityAlertDraft: CommunityAlertDraftCommanderSchema,
  requiresOfficerApproval: z.literal(true).default(true),
});

export type ForestCommanderModelOutput = z.infer<
  typeof ForestCommanderModelOutputSchema
>;

export interface ForestCommanderPlanRecord extends ForestCommanderModelOutput {
  planId: string;
  incidentId: string;
  divisionId: string;
  planVersion: number;
  triggerEventId: string;
  triggerReason: string;
  modelName: string;
  promptVersion: string;
  approvalStatus: PlanApprovalStatus;
  supersededByPlanId?: string;
  deterministicCandidates: PatrolCandidateScore[];
  toolCallsUsed: number;
  toolAuditTrail: ToolAuditEntry[];
  advisoryOnly: true;
  createdAt: string;
  updatedAt: string;
}

export const CommanderOfficerDecisionInputSchema = z.discriminatedUnion(
  "decision",
  [
    z.object({
      decision: z.literal("APPROVED"),
      notes: z.string().trim().max(1000).optional(),
    }),
    z.object({
      decision: z.literal("REJECTED"),
      rejectionReason: NonEmptyTextSchema.max(1000),
      notes: z.string().trim().max(1000).optional(),
    }),
    z
      .object({
        decision: z.literal("MODIFIED"),
        selectedTeamIds: z.array(NonEmptyIdSchema).min(1).optional(),
        editedAlertDraft: CommunityAlertDraftCommanderSchema.optional(),
        notes: NonEmptyTextSchema.max(1000),
      })
      .refine(
        (v) => Boolean(v.selectedTeamIds || v.editedAlertDraft),
        {
          message:
            "MODIFIED decision must provide selectedTeamIds and/or editedAlertDraft.",
        },
      ),
  ],
);

export type CommanderOfficerDecisionInput = z.infer<
  typeof CommanderOfficerDecisionInputSchema
>;

export interface CommanderPlanOfficerDecision {
  decisionId: string;
  planId: string;
  incidentId: string;
  divisionId: string;
  officerId: string;
  decision: "APPROVED" | "REJECTED" | "MODIFIED";
  selectedTeamIds?: string[];
  editedAlertDraft?: z.infer<typeof CommunityAlertDraftCommanderSchema>;
  rejectionReason?: string;
  notes?: string;
  decidedAt: string;
}

export interface CommanderAuditLogRecord {
  auditId: string;
  planId: string;
  incidentId: string;
  divisionId: string;
  triggerEventId: string;
  modelName: string;
  promptVersion: string;
  approvalStatus: PlanApprovalStatus;
  toolCallsUsed: number;
  latestOfficerDecisionId?: string;
  createdAt: string;
  updatedAt: string;
}

export const EvaluateCommanderPlanInputSchema = z.object({
  incidentId: NonEmptyIdSchema,
  divisionId: z.string().trim().min(1).default("div-similipal"),
  eventId: z.string().trim().min(1).optional(),
  triggerReason: z
    .enum([
      "SIGHTING_VERIFIED",
      "ROUTE_OBSTRUCTED",
      "PATROL_STATUS_CHANGED",
      "RISK_LEVEL_CHANGED",
      "MANUAL_EVALUATION",
      "REGENERATION",
    ])
    .default("MANUAL_EVALUATION"),
  officerGuidance: z.string().trim().max(1000).optional(),
});

export type EvaluateCommanderPlanInput = z.infer<
  typeof EvaluateCommanderPlanInputSchema
>;

