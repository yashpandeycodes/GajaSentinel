
import type {
  IncidentStatus,
} from "@/generated/prisma/enums";

export const INCIDENT_TRANSITIONS: Record<
  IncidentStatus,
  IncidentStatus[]
> = {
  OPEN: ["UNDER_REVIEW"],

  UNDER_REVIEW: ["VERIFIED"],

  VERIFIED: [
    "RESPONSE_PLANNED",
    "ESCALATED",
  ],

  RESPONSE_PLANNED: [
    "RESPONDING",
    "ESCALATED",
  ],

  RESPONDING: [
    "RESOLVED",
    "ESCALATED",
  ],

  ESCALATED: [
    "RESPONSE_PLANNED",
    "RESPONDING",
    "RESOLVED",
  ],

  RESOLVED: [
    "CLOSED",
    "ESCALATED",
  ],

  CLOSED: [],
};

export function canTransitionIncident(
  currentStatus: IncidentStatus,
  nextStatus: IncidentStatus
): boolean {
  return INCIDENT_TRANSITIONS[currentStatus]
    .includes(nextStatus);
}

export function getAllowedIncidentTransitions(
  currentStatus: IncidentStatus
): IncidentStatus[] {
  return [...INCIDENT_TRANSITIONS[currentStatus]];
}
