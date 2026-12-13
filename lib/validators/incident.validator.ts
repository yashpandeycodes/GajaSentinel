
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
  resolutionNote: z.string().trim().min(2).max(2000).optional(),
  verificationNote: z.string().trim().min(2).max(2000).optional(),
}).strict();

export const updateIncidentRiskSchema = z.object({
  riskLevel: riskLevelSchema,
}).strict();

export const createOfficerIncidentSchema = z.object({
  title: z.string().trim().min(5).max(200),
  description: z.string().trim().min(6).max(2000),
  village: z.string().trim().min(1).max(100).optional(),
  district: z.string().trim().min(1).max(100).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  elephantCount: z.number().int().min(1).max(1000).optional(),
  riskLevel: riskLevelSchema.default("MEDIUM"),
  verifyAtCreation: z.boolean().default(false),
}).strict();
