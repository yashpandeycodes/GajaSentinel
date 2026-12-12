
import type {
  AssignmentStatus,
  ResponderStatus,
} from "@/generated/prisma/enums";

export const ACTIVE_ASSIGNMENT_STATUSES:
  AssignmentStatus[] = [
    "PENDING",
    "ACCEPTED",
    "EN_ROUTE",
    "ON_SITE",
  ];

export const ASSIGNMENT_TRANSITIONS: Record<
  AssignmentStatus,
  AssignmentStatus[]
> = {
  PENDING: [
    "ACCEPTED",
    "REJECTED",
    "CANCELLED",
  ],

  ACCEPTED: [
    "EN_ROUTE",
    "CANCELLED",
  ],

  EN_ROUTE: [
    "ON_SITE",
    "CANCELLED",
  ],

  ON_SITE: [
    "COMPLETED",
    "CANCELLED",
  ],

  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function canTransitionAssignment(
  currentStatus: AssignmentStatus,
  nextStatus: AssignmentStatus
): boolean {
  return ASSIGNMENT_TRANSITIONS[currentStatus]
    .includes(nextStatus);
}

export function getAllowedAssignmentTransitions(
  currentStatus: AssignmentStatus
): AssignmentStatus[] {
  return [...ASSIGNMENT_TRANSITIONS[currentStatus]];
}

export function getResponderStatus(
  assignmentStatus: AssignmentStatus
): ResponderStatus {
  switch (assignmentStatus) {
    case "PENDING":
    case "ACCEPTED":
      return "ASSIGNED";

    case "EN_ROUTE":
      return "EN_ROUTE";

    case "ON_SITE":
      return "ON_SITE";

    case "COMPLETED":
    case "REJECTED":
    case "CANCELLED":
      return "AVAILABLE";
  }
}


