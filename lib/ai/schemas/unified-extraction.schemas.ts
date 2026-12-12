import { z } from "zod";
import { CoordinatesSchema, NonEmptyTextSchema } from "@/lib/commander/schemas/shared";
import {
  ImageIntelligenceResultSchema,
  VoiceIntelligenceResultSchema,
} from "./intelligence.schemas";

export const EvidenceSourceTypeSchema = z.enum([
  "CITIZEN_INPUT",
  "IMAGE_EVIDENCE",
  "AUDIO_EVIDENCE",
  "GPS_METADATA",
  "EXISTING_DATABASE",
]);
export type EvidenceSourceType = z.infer<typeof EvidenceSourceTypeSchema>;

export const EvidenceEpistemicCategorySchema = z.enum([
  "REPORTED",
  "AI_OBSERVED",
  "VERIFIED_FACT",
  "DEVICE_METADATA",
]);
export type EvidenceEpistemicCategory = z.infer<
  typeof EvidenceEpistemicCategorySchema
>;

export const UnifiedIncidentCategorySchema = z.enum([
  "elephant_sighting",
  "crop_damage",
  "property_damage",
  "corridor_crossing",
  "road_blockage",
  "human_encounter",
  "unclear",
]);

export const ExposureLevelSchema = z.enum([
  "NONE",
  "LOW",
  "MEDIUM",
  "HIGH",
  "UNKNOWN",
]);

function makeAttributedFieldSchema<T extends z.ZodTypeAny>(valueSchema: T) {
  return z.object({
    value: valueSchema,
    source: EvidenceSourceTypeSchema.nullable(),
    evidenceCategory: EvidenceEpistemicCategorySchema.nullable(),
  });
}

export const UnifiedExtractionInputSchema = z
  .object({
    reportId: z.string().trim().min(1).optional(),
    incidentId: z.string().trim().min(1).optional(),
    citizenDescription: z.string().trim().max(4000).optional(),
    citizenReportedCount: z.number().int().min(0).max(500).nullable().optional(),
    imageEvidenceId: z.string().trim().min(1).optional(),
    imageAnalysis: ImageIntelligenceResultSchema.optional(),
    voiceEvidenceId: z.string().trim().min(1).optional(),
    voiceAnalysis: VoiceIntelligenceResultSchema.optional(),
    originalTranscript: z.string().trim().max(8000).nullable().optional(),
    translatedTranscript: z.string().trim().max(8000).nullable().optional(),
    gpsCoordinates: CoordinatesSchema.optional(),
    gpsAccuracyMeters: z.number().positive().max(50_000).optional(),
    submissionTimestamp: z.string().datetime({ offset: true }),
    existingDatabaseContext: z
      .object({
        village: z.string().trim().optional(),
        district: z.string().trim().optional(),
        incidentStatus: z.string().trim().optional(),
        verifiedByOfficer: z.boolean().optional(),
        verifiedElephantCount: z.number().int().min(0).max(500).nullable().optional(),
        notes: z.string().trim().max(1000).optional(),
      })
      .optional(),
  })
  .refine(
    (d) =>
      Boolean(
        d.citizenDescription ||
          d.imageAnalysis ||
          d.voiceAnalysis ||
          d.originalTranscript ||
          d.translatedTranscript ||
          d.gpsCoordinates ||
          d.existingDatabaseContext,
      ),
    {
      message:
        "Unified extraction requires at least one evidence or metadata source.",
    },
  );

export type UnifiedExtractionInput = z.infer<typeof UnifiedExtractionInputSchema>;

/**
 * Strict schema validated on Gemini's structured JSON output before persistence.
 */
export const UnifiedExtractionModelOutputSchema = z.object({
  incidentCategory: makeAttributedFieldSchema(UnifiedIncidentCategorySchema),
  reportedElephantCount: makeAttributedFieldSchema(
    z.number().int().min(0).max(500).nullable(),
  ),
  locationDescription: makeAttributedFieldSchema(
    z.string().trim().min(1).nullable(),
  ),
  reportedMovementDirection: makeAttributedFieldSchema(
    z.string().trim().min(1).nullable(),
  ),
  sightingTimestamp: makeAttributedFieldSchema(
    z.string().trim().min(1).nullable(),
  ),
  environmentalObservations: z.array(
    z.object({
      observation: NonEmptyTextSchema,
      source: EvidenceSourceTypeSchema,
      evidenceCategory: z.enum(["REPORTED", "AI_OBSERVED", "VERIFIED_FACT"]),
    }),
  ),
  potentialHumanExposure: makeAttributedFieldSchema(
    z.object({
      level: ExposureLevelSchema,
      rationale: NonEmptyTextSchema,
    }),
  ),
  potentialCropExposure: makeAttributedFieldSchema(
    z.object({
      level: ExposureLevelSchema,
      rationale: NonEmptyTextSchema,
    }),
  ),
  evidenceReferences: z.array(
    z.object({
      source: EvidenceSourceTypeSchema,
      referenceId: z.string().trim().min(1).nullable(),
      summary: NonEmptyTextSchema,
      evidenceCategory: EvidenceEpistemicCategorySchema,
    }),
  ),
  contradictions: z.array(
    z.object({
      contradictionId: NonEmptyTextSchema,
      field: NonEmptyTextSchema,
      sources: z.array(EvidenceSourceTypeSchema).min(2),
      description: NonEmptyTextSchema,
      severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
      flaggedForOfficerReview: z.literal(true).default(true),
    }),
  ),
  missingInformation: z.array(NonEmptyTextSchema),
  uncertaintyNotes: z.array(NonEmptyTextSchema),
  epistemicDistinction: z.object({
    reportedClaims: z.array(NonEmptyTextSchema),
    aiObservedSignals: z.array(NonEmptyTextSchema),
    verifiedFacts: z.array(NonEmptyTextSchema),
  }),
  requiresHumanVerification: z.literal(true).default(true),
  advisoryOnly: z.literal(true).default(true),
});

export type UnifiedExtractionModelOutput = z.infer<
  typeof UnifiedExtractionModelOutputSchema
>;

export interface UnifiedIncidentIntelligence extends UnifiedExtractionModelOutput {
  extractionId: string;
  requestId: string;
  reportId: string | null;
  incidentId: string | null;
  submissionTimestamp: string;
  extractedAt: string;
  modelName: string;
  correctionAttemptsUsed: number;
  deviceGps: {
    coordinates: { lat: number; lng: number } | null;
    accuracyMeters: number | null;
    source: "GPS_METADATA" | null;
    overwrittenByAI: false;
  };
}

