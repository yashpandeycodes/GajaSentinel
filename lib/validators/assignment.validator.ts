
import { z } from "zod";

export const assignmentIdSchema = z.string().uuid();

export const assignmentStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "REJECTED",
  "EN_ROUTE",
  "ON_SITE",
  "COMPLETED",
  "CANCELLED",
]);

export const createAssignmentSchema = z.object({
  incidentId: z.string().uuid(),

  responderId: z.string().uuid(),

  instructions: z.string()
    .trim()
    .min(5)
    .max(2000)
    .optional(),
}).strict();

export const assignmentQuerySchema = z.object({
  page: z.coerce.number()
    .int().min(1).max(10000).default(1),

  limit: z.coerce.number()
    .int().min(1).max(100).default(20),

  status: assignmentStatusSchema.optional(),

  incidentId: z.string().uuid().optional(),

  responderId: z.string().uuid().optional(),
});


export const updateAssignmentStatusSchema = z.object({
  status: z.enum([
    "ACCEPTED",
    "REJECTED",
    "EN_ROUTE",
    "ON_SITE",
    "COMPLETED",
    "CANCELLED",
  ]),
  rejectionReason: z.string().trim().min(2).max(1000).optional(),
}).strict();
