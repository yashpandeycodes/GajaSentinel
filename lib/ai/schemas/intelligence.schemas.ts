import { z } from "zod";
import {
  CommunityAlertDraftSchema,
  PatrolAssignmentProposalSchema,
  ResponseOptionSchema,
} from "@/lib/commander/schemas/recommendations";
import {
  CoordinatesSchema,
  NonEmptyIdSchema,
  NonEmptyTextSchema,
  PriorityLevelSchema,
} from "@/lib/commander/schemas/shared";

export const RiskTierSchema = z.enum([
  "UNKNOWN",
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);
export type RiskTier = z.infer<typeof RiskTierSchema>;

export const AIProcessingStatusSchema = z.enum([
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "REQUIRES_REVIEW",
]);

export const MediaSourceSchema = z
  .object({
    mimeType: z.string().trim().min(1),
    dataBase64: z.string().trim().min(1).optional(),
    fileUri: z.string().url().optional(),
  })
  .refine((m) => Boolean(m.dataBase64 || m.fileUri), {
    message: "Media source must provide either dataBase64 or fileUri.",
  });

export type MediaSourceInput = z.infer<typeof MediaSourceSchema>;

// 1. Image Intelligence
export const ImageIntelligenceInputSchema = z.object({
  reportId: NonEmptyIdSchema.optional(),
  image: MediaSourceSchema,
  reporterNotes: z.string().trim().max(2000).optional(),
  location: CoordinatesSchema.optional(),
  observedAt: z.string().datetime({ offset: true }).optional(),
});
export type ImageIntelligenceInput = z.infer<typeof ImageIntelligenceInputSchema>;

export const ImageIntelligenceResultSchema = z.object({
  possibleElephantPresent: z.boolean(),
  visibleCountEstimate: z.object({
    approximate: z.number().int().min(0).max(500).nullable(),
    min: z.number().int().min(0).max(500).nullable(),
    max: z.number().int().min(0).max(500).nullable(),
    multipleElephantsVisible: z.boolean(),
    note: NonEmptyTextSchema,
  }),
  imageQuality: z.object({
    isBlurry: z.boolean(),
    isDark: z.boolean(),
    insufficientEvidence: z.boolean(),
    qualityRating: z.enum(["CLEAR", "PARTIAL", "POOR", "UNUSABLE"]),
    notes: z.array(NonEmptyTextSchema),
  }),
  evidenceConfidence: z.object({
    level: z.enum(["NONE", "LOW", "MEDIUM", "HIGH"]),
    visualBasis: NonEmptyTextSchema,
    calibrationNote: NonEmptyTextSchema,
    isCalibratedProbability: z.literal(false).default(false),
  }),
  observations: z.object({
    environmentalDetails: z.array(NonEmptyTextSchema),
    elephantIndicators: z.array(NonEmptyTextSchema),
    notes: z.array(NonEmptyTextSchema),
  }),
  visibleHumanPresence: z.object({
    detected: z.boolean(),
    details: NonEmptyTextSchema,
  }),
  uncertaintyNotes: z.array(NonEmptyTextSchema),
  suggestedRiskLevel: RiskTierSchema.default("UNKNOWN"),
  summary: NonEmptyTextSchema,
  requiresHumanVerification: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});
export type ImageIntelligenceResult = z.infer<typeof ImageIntelligenceResultSchema>;

// 2. Voice Intelligence
export const VoiceIntelligenceInputSchema = z.object({
  reportId: NonEmptyIdSchema.optional(),
  audio: MediaSourceSchema,
  expectedLanguageHint: z.string().trim().max(50).optional(),
  locationContext: z.string().trim().max(200).optional(),
});
export type VoiceIntelligenceInput = z.infer<typeof VoiceIntelligenceInputSchema>;

export const VoiceIntelligenceResultSchema = z.object({
  detectedLanguage: NonEmptyTextSchema,
  speechDetected: z.boolean(),
  audioQuality: z.enum(["CLEAR", "NOISY", "POOR", "UNINTELLIGIBLE", "SILENT"]),
  originalTranscript: z.string().trim().min(1).nullable(),
  translatedTranscript: z.string().trim().min(1).nullable(),
  englishOperationalSummary: NonEmptyTextSchema,
  odiaCitizenSummary: NonEmptyTextSchema,
  incidentType: z.enum([
    "elephant_sighting",
    "crop_damage",
    "corridor_movement",
    "human_encounter",
    "no_incident_reported",
    "unclear",
  ]),
  incidentDescription: z.string().trim().min(1).nullable(),
  reportedCount: z.number().int().min(0).max(500).nullable(),
  locationDescription: z.string().trim().min(1).nullable(),
  nearbyLandmarks: z.array(NonEmptyTextSchema),
  movementDirection: z.string().trim().min(1).nullable(),
  approximateSightingTime: z.string().trim().min(1).nullable(),
  peopleOrCropsAtRisk: z.boolean().nullable(),
  urgencyIndicators: z.array(NonEmptyTextSchema),
  uncertaintyNotes: z.array(NonEmptyTextSchema),
  suggestedRiskLevel: RiskTierSchema.default("UNKNOWN"),
  confidence: z.number().min(0).max(1),
  requiresHumanVerification: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});
export type VoiceIntelligenceResult = z.infer<typeof VoiceIntelligenceResultSchema>;

// 3. Structured Extraction
export const StructuredExtractionInputSchema = z.object({
  reportId: NonEmptyIdSchema.optional(),
  rawText: NonEmptyTextSchema.max(8000),
  sourceType: z.enum(["CITIZEN_REPORT", "PATROL_LOG", "VOICE_TRANSCRIPT", "ALERT_FEEDBACK"]).default("CITIZEN_REPORT"),
  locationHint: z
    .object({
      village: z.string().trim().optional(),
      district: z.string().trim().optional(),
      coordinates: CoordinatesSchema.optional(),
    })
    .optional(),
});
export type StructuredExtractionInput = z.infer<typeof StructuredExtractionInputSchema>;

export const StructuredExtractionResultSchema = z.object({
  elephantCountEstimate: z.number().int().min(0).max(500).nullable(),
  herdBehavior: z.string().trim().min(1),
  damageOrConflictType: z.enum([
    "NONE_REPORTED",
    "CROP_RAIDING",
    "PROPERTY_DAMAGE",
    "CORRIDOR_CROSSING",
    "ROAD_BLOCKAGE",
    "HUMAN_ENCOUNTER",
    "INJURY_OR_FATALITY",
    "UNKNOWN",
  ]),
  locationClues: z.object({
    villages: z.array(NonEmptyTextSchema),
    landmarks: z.array(NonEmptyTextSchema),
    corridors: z.array(NonEmptyTextSchema),
  }),
  temporalHints: z.array(NonEmptyTextSchema),
  suggestedRiskLevel: RiskTierSchema,
  confidence: z.number().min(0).max(1),
  missingCriticalFields: z.array(NonEmptyTextSchema),
  summary: NonEmptyTextSchema,
  requiresHumanVerification: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});
export type StructuredExtractionResult = z.infer<typeof StructuredExtractionResultSchema>;

// 4. Duplicate Detection
export const SightingSummaryCandidateSchema = z.object({
  reportId: NonEmptyIdSchema,
  description: NonEmptyTextSchema,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  village: z.string().trim().optional(),
  elephantCount: z.number().int().min(0).nullable().optional(),
  observedAt: z.string().datetime({ offset: true }),
  status: z.string().trim().optional(),
});
export type SightingSummaryCandidate = z.infer<typeof SightingSummaryCandidateSchema>;

export const DuplicateDetectionInputSchema = z.object({
  targetReport: SightingSummaryCandidateSchema,
  candidateReports: z.array(SightingSummaryCandidateSchema).max(25),
  maxRadiusMeters: z.number().positive().max(50_000).default(2_500),
  timeWindowMinutes: z.number().int().positive().max(1_440).default(180),
});
export type DuplicateDetectionInput = z.infer<typeof DuplicateDetectionInputSchema>;

export const DuplicateCandidateMatchSchema = z.object({
  candidateReportId: NonEmptyIdSchema,
  similarityScore: z.number().min(0).max(1),
  distanceMeters: z.number().nonnegative(),
  timeDeltaMinutes: z.number().nonnegative(),
  reasons: z.array(NonEmptyTextSchema),
});

export const DuplicateDetectionResultSchema = z.object({
  isLikelyDuplicate: z.boolean(),
  duplicateConfidence: z.number().min(0).max(1),
  matchedReportId: NonEmptyIdSchema.nullable(),
  candidates: z.array(DuplicateCandidateMatchSchema),
  recommendation: z.enum([
    "MARK_DUPLICATE_FOR_REVIEW",
    "KEEP_SEPARATE",
    "NEEDS_OFFICER_REVIEW",
  ]),
  summary: NonEmptyTextSchema,
  requiresHumanVerification: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});
export type DuplicateDetectionResult = z.infer<typeof DuplicateDetectionResultSchema>;

// 5. Incident Correlation
export const IncidentCandidateSummarySchema = z.object({
  incidentId: NonEmptyIdSchema,
  title: NonEmptyTextSchema,
  description: z.string().trim().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  village: z.string().trim().optional(),
  elephantCount: z.number().int().min(0).nullable().optional(),
  riskLevel: RiskTierSchema,
  status: z.string().trim(),
  updatedAt: z.string().datetime({ offset: true }),
});
export type IncidentCandidateSummary = z.infer<typeof IncidentCandidateSummarySchema>;

export const IncidentCorrelationInputSchema = z.object({
  report: SightingSummaryCandidateSchema,
  activeIncidents: z.array(IncidentCandidateSummarySchema).max(25),
  nearbyClusterSummary: z.string().trim().optional(),
});
export type IncidentCorrelationInput = z.infer<typeof IncidentCorrelationInputSchema>;

export const IncidentCorrelationResultSchema = z.object({
  correlatedIncidentId: NonEmptyIdSchema.nullable(),
  correlationScore: z.number().min(0).max(1),
  correlationType: z.enum([
    "SAME_HERD_MOVEMENT",
    "CORROBORATING_SIGHTING",
    "SEPARATE_EVENT",
    "UNCERTAIN",
  ]),
  movementVectorSummary: NonEmptyTextSchema,
  sharedCorridorOrZone: z.string().trim().nullable(),
  linkedReportIds: z.array(NonEmptyIdSchema),
  reasoning: NonEmptyTextSchema,
  requiresHumanVerification: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});
export type IncidentCorrelationResult = z.infer<typeof IncidentCorrelationResultSchema>;

// 6. Incident Summarization
export const IncidentSummarizationInputSchema = z.object({
  incidentId: NonEmptyIdSchema,
  title: NonEmptyTextSchema,
  status: NonEmptyTextSchema,
  verificationStatus: z.string().trim().optional(),
  riskLevel: RiskTierSchema,
  verified: z.boolean(),
  verifiedAt: z.string().datetime({ offset: true }).nullable().optional(),
  verifiedByName: z.string().trim().optional(),
  elephantCountVerified: z.number().int().min(0).max(500).nullable().optional(),
  location: CoordinatesSchema,
  village: z.string().trim().optional(),
  district: z.string().trim().optional(),
  triggerReason: z
    .enum([
      "INITIAL",
      "REPORT_ADDED",
      "VERIFICATION_UPDATED",
      "ASSIGNMENT_UPDATED",
      "RISK_UPDATED",
      "MANUAL_REGENERATION",
    ])
    .default("INITIAL"),
  reports: z.array(
    z.object({
      reportId: NonEmptyIdSchema,
      description: NonEmptyTextSchema,
      status: NonEmptyTextSchema,
      observedAt: z.string().datetime({ offset: true }),
      elephantCount: z.number().int().min(0).max(500).nullable().optional(),
      sourceType: z.string().trim().optional(),
    }),
  ),
  unifiedExtractions: z
    .array(
      z.object({
        extractionId: NonEmptyIdSchema,
        summary: NonEmptyTextSchema,
        contradictions: z.array(NonEmptyTextSchema).default([]),
        missingInformation: z.array(NonEmptyTextSchema).default([]),
      }),
    )
    .default([]),
  imageAnalyses: z
    .array(
      z.object({
        evidenceId: NonEmptyIdSchema.optional(),
        possibleElephantPresent: z.boolean().nullable().optional(),
        approximateCount: z.number().int().min(0).nullable().optional(),
        qualityRating: z.string().trim().optional(),
        summary: NonEmptyTextSchema,
        observedAt: z.string().datetime({ offset: true }).optional(),
      }),
    )
    .default([]),
  voiceTranscripts: z
    .array(
      z.object({
        evidenceId: NonEmptyIdSchema.optional(),
        detectedLanguage: z.string().trim().optional(),
        originalTranscript: z.string().trim().nullable().optional(),
        translatedTranscript: z.string().trim().nullable().optional(),
        reportedCount: z.number().int().min(0).nullable().optional(),
        observedAt: z.string().datetime({ offset: true }).optional(),
      }),
    )
    .default([]),
  nearbySettlements: z
    .array(
      z.object({
        villageId: NonEmptyIdSchema,
        name: NonEmptyTextSchema,
        distanceMeters: z.number().nonnegative().optional(),
        population: z.number().int().nonnegative().optional(),
      }),
    )
    .default([]),
  assignments: z
    .array(
      z.object({
        assignmentId: NonEmptyIdSchema,
        responderName: NonEmptyTextSchema,
        status: NonEmptyTextSchema,
        updatedAt: z.string().datetime({ offset: true }).optional(),
      }),
    )
    .default([]),
  historicalEvents: z
    .array(
      z.object({
        timestamp: z.string().datetime({ offset: true }),
        event: NonEmptyTextSchema,
        category: z.string().trim().default("EVENT"),
        verified: z.boolean().default(false),
      }),
    )
    .default([]),
  timelineNotes: z.array(NonEmptyTextSchema).default([]),
});
export type IncidentSummarizationInput = z.infer<typeof IncidentSummarizationInputSchema>;

export const IncidentSummaryModelOutputSchema = z.object({
  incidentId: NonEmptyIdSchema,
  shortSummary: NonEmptyTextSchema,
  shortSummaryOdia: NonEmptyTextSchema,
  detailedSummary: NonEmptyTextSchema,
  detailedSummaryOdia: NonEmptyTextSchema,
  confirmedFacts: z.array(
    z.object({
      statement: NonEmptyTextSchema,
      source: NonEmptyTextSchema,
      timestamp: z.string().trim().nullable().optional(),
    }),
  ),
  reportedClaims: z.array(
    z.object({
      statement: NonEmptyTextSchema,
      source: NonEmptyTextSchema,
      timestamp: z.string().trim().nullable().optional(),
    }),
  ),
  uncertainties: z.array(NonEmptyTextSchema),
  contradictions: z.array(NonEmptyTextSchema),
  missingInformation: z.array(NonEmptyTextSchema),
  relatedReportCount: z.number().int().nonnegative(),
  elephantCountSummary: z.object({
    minReported: z.number().int().nonnegative().nullable(),
    maxReported: z.number().int().nonnegative().nullable(),
    verifiedCount: z.number().int().nonnegative().nullable(),
    explanation: NonEmptyTextSchema,
  }),
  nearbySettlementsSummary: NonEmptyTextSchema,
  responderAssignmentSummary: NonEmptyTextSchema,
  chronologicalTimeline: z.array(
    z.object({
      timestamp: NonEmptyTextSchema,
      event: NonEmptyTextSchema,
      category: NonEmptyTextSchema,
      verified: z.boolean(),
    }),
  ),
  operationalStatus: NonEmptyTextSchema,
  recommendedOfficerAttention: z.array(NonEmptyTextSchema),
  confidence: z.number().min(0).max(1),
  advisoryOnly: z.literal(true).default(true),
});

export type IncidentSummaryModelOutput = z.infer<
  typeof IncidentSummaryModelOutputSchema
>;

export interface IncidentSummaryResult extends IncidentSummaryModelOutput {
  summaryId: string;
  version: number;
  triggerReason: string;
  modelName: string;
  promptVersion: string;
  generatedAt: string;
}

// 7. AI Planning
export const AIPlanningInputSchema = z.object({
  incidentId: NonEmptyIdSchema,
  divisionId: NonEmptyIdSchema.optional(),
  objectiveFocus: z.string().trim().max(500).optional(),
  incidentSummary: z.object({
    title: NonEmptyTextSchema,
    priority: PriorityLevelSchema,
    location: CoordinatesSchema,
    verified: z.boolean(),
    elephantCount: z.number().int().min(0).nullable().optional(),
  }),
  nearbyVillages: z
    .array(
      z.object({
        villageId: NonEmptyIdSchema,
        name: NonEmptyTextSchema,
        distanceKm: z.number().nonnegative().optional(),
        estimatedPopulation: z.number().int().nonnegative().optional(),
      }),
    )
    .default([]),
  candidateTeams: z
    .array(
      z.object({
        teamId: NonEmptyIdSchema,
        callSign: NonEmptyTextSchema,
        status: NonEmptyTextSchema,
        suitabilityScore: z.number().min(0).max(100).optional(),
        estimatedTravelMinutes: z.number().nonnegative().optional(),
        routeFeasible: z.boolean().optional(),
        isStraightLineApprox: z.boolean().optional(),
      }),
    )
    .default([]),
  activeObstructions: z
    .array(
      z.object({
        obstructionId: NonEmptyIdSchema,
        reason: NonEmptyTextSchema,
        severity: NonEmptyTextSchema,
      }),
    )
    .default([]),
});
export type AIPlanningInput = z.infer<typeof AIPlanningInputSchema>;

export const AIPlanningResultSchema = z.object({
  incidentId: NonEmptyIdSchema,
  planSummary: NonEmptyTextSchema,
  priority: PriorityLevelSchema,
  responseOptions: z.array(ResponseOptionSchema).min(1),
  contingencyNotes: z.array(NonEmptyTextSchema),
  patrolProposals: z.array(PatrolAssignmentProposalSchema),
  alertDrafts: z.array(CommunityAlertDraftSchema),
  requiresOfficerApproval: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});
export type AIPlanningResult = z.infer<typeof AIPlanningResultSchema>;

// 8. Situation Briefing
export const SituationBriefingInputSchema = z.object({
  divisionId: NonEmptyIdSchema,
  shiftWindowLabel: NonEmptyTextSchema.default("Current Operational Shift"),
  activeIncidents: z.array(IncidentCandidateSummarySchema).max(50),
  pendingReportsCount: z.number().int().nonnegative().default(0),
  availablePatrolCount: z.number().int().nonnegative().default(0),
  busyPatrolCount: z.number().int().nonnegative().default(0),
  activeObstructionsCount: z.number().int().nonnegative().default(0),
  recentAlertsCount: z.number().int().nonnegative().default(0),
});
export type SituationBriefingInput = z.infer<typeof SituationBriefingInputSchema>;

export const SituationBriefingResultSchema = z.object({
  briefingTitle: NonEmptyTextSchema,
  divisionId: NonEmptyIdSchema,
  overallThreatLevel: PriorityLevelSchema,
  executiveBrief: NonEmptyTextSchema,
  hotspotSummaries: z.array(
    z.object({
      areaName: NonEmptyTextSchema,
      incidentIds: z.array(NonEmptyIdSchema),
      riskLevel: PriorityLevelSchema,
      summary: NonEmptyTextSchema,
    }),
  ),
  patrolReadinessNotes: NonEmptyTextSchema,
  pendingHumanDecisions: z.array(NonEmptyTextSchema),
  publicAdvisoryDrafts: z.array(CommunityAlertDraftSchema),
  requiresOfficerApproval: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});
export type SituationBriefingResult = z.infer<typeof SituationBriefingResultSchema>;

// 9. Gemini Health Check Data
export const GeminiHealthDataSchema = z.object({
  configured: z.boolean(),
  reachable: z.boolean(),
  healthStatus: z.enum(["healthy", "degraded", "unconfigured", "unavailable"]),
  model: NonEmptyTextSchema,
  latencyMs: z.number().nonnegative(),
  checkedAt: z.string().datetime({ offset: true }),
  reason: z.string().optional(),
});
export type GeminiHealthData = z.infer<typeof GeminiHealthDataSchema>;

