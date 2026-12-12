
import { z } from "zod";

export const responderStatusSchema = z.enum([
  "AVAILABLE",
  "ASSIGNED",
  "EN_ROUTE",
  "ON_SITE",
  "UNAVAILABLE",
  "OFF_DUTY",
]);

export const responderQuerySchema = z.object({
  page: z.coerce.number()
    .int().min(1).max(10000).default(1),

  limit: z.coerce.number()
    .int().min(1).max(100).default(20),

  status: responderStatusSchema.optional(),

  division: z.string()
    .trim().min(1).max(100).optional(),

  search: z.string()
    .trim().min(1).max(100).optional(),
});

export const updateResponderStatusSchema = z.object({
  status: z.enum([
    "AVAILABLE",
    "UNAVAILABLE",
    "OFF_DUTY",
  ]),
}).strict();
