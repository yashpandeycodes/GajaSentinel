import type { Prisma } from "@/generated/prisma/client";

import type {
  IncidentStatus,
} from "@/generated/prisma/enums";

import {
  ACTIVE_ASSIGNMENT_STATUSES,
} from "@/lib/assignment-lifecycle";

export async function validateIncidentConsistency(
  tx: Prisma.TransactionClient,
  incidentId: string,
  nextStatus: IncidentStatus
): Promise<string | null> {

  const activeAssignments =
    await tx.assignment.count({
      where: {
        incidentId,
        status: {
          in: ACTIVE_ASSIGNMENT_STATUSES,
        },
      },
    });

  const operationalAssignments =
    await tx.assignment.count({
      where: {
        incidentId,
        status: {
          in: ["EN_ROUTE", "ON_SITE"],
        },
      },
    });

  if (
    nextStatus === "RESPONDING" &&
    operationalAssignments === 0
  ) {
    return "Incident requires an operational assignment before responding";
  }

  if (
    ["RESOLVED", "CLOSED"].includes(nextStatus) &&
    activeAssignments > 0
  ) {
    return "Incident has active responder assignments";
  }

  if (
    nextStatus === "RESPONSE_PLANNED" &&
    operationalAssignments > 0
  ) {
    return "Incident has responders already in operation";
  }

  return null;
}
