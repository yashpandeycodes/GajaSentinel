
import { z } from "zod";

export const incidentIdSchema = z.string().uuid();

export const incidentStatusSchema = z.enum([
  "OPEN",
  "UNDER_REVIEW",
  "VERIFIED",
  "RESPONSE_PLANNED",
  "RESPONDING",
  "ESCALATED",
  "RESOLVED",
  "CLOSED",
]);

export const riskLevelSchema = z.enum([
  "UNKNOWN",
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);

export const incidentQuerySchema = z.object({
  page: z.coerce.number()
    .int().min(1).max(10000).default(1),

  limit: z.coerce.number()
    .int().min(1).max(100).default(20),

  status: incidentStatusSchema.optional(),

  riskLevel: riskLevelSchema.optional(),

  district: z.string()
    .trim().min(1).max(100).optional(),

  search: z.string()
    .trim().min(1).max(200).optional(),
});


export const updateIncidentStatusSchema = z.object({
  status: incidentStatusSchema,
}).strict();

export const updateIncidentRiskSchema = z.object({
  riskLevel: riskLevelSchema,
}).strict();
