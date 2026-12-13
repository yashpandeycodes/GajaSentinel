
import { z } from "zod";

const mediaUrl = z.string().url().max(2048).refine(
  (value) => value.startsWith("https://"),
  { message: "Media URL must use HTTPS" }
);

export const createReportSchema = z.object({
  description: z.string().trim().min(10).max(2000),

  latitude: z.number().min(-90).max(90),

  longitude: z.number().min(-180).max(180),

  village: z.string().trim().min(1).max(100).optional(),

  district: z.string().trim().min(1).max(100).optional(),

  elephantCount: z.number().int().min(1).max(1000).optional(),

  imageUrl: mediaUrl.optional(),

  videoUrl: mediaUrl.optional(),

  audioUrl: mediaUrl.optional(),

  observedAt: z.string().datetime({ offset: true })
    .refine(
      (value) => new Date(value).getTime() <= Date.now(),
      { message: "Observation time cannot be in the future" }
    )
    .optional(),
}).strict();

export const reportIdSchema = z.string().uuid();

export const reportQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  status: z.enum([
    "SUBMITTED",
    "PROCESSING",
    "PENDING_VERIFICATION",
    "VERIFIED",
    "REJECTED",
    "DUPLICATE",
  ]).optional(),
});


export const verifyReportSchema = z.discriminatedUnion(
  "decision",
  [
    z.object({
      decision: z.literal("VERIFY"),

      title: z.string().trim().min(5).max(200),

      riskLevel: z.enum([
        "UNKNOWN",
        "LOW",
        "MEDIUM",
        "HIGH",
        "CRITICAL",
      ]),

      note: z.string().trim().min(1).max(2000).optional(),
    }).strict(),

    z.object({
      decision: z.literal("REJECT"),

      note: z.string().trim().min(1).max(2000).optional(),
    }).strict(),

    z.object({
      decision: z.literal("REVIEW"),

      reviewStatus: z.enum([
        "UNDER_REVIEW",
        "MORE_INFO_REQUIRED",
        "UNABLE_TO_VERIFY",
      ]),

      note: z.string().trim().min(1).max(2000).optional(),
    }).strict(),
  ]
);
