import type {
  HerdCountOption,
  Incident,
  IncidentFilters,
  IncidentPriority,
  MovementDirection,
  OfficerVerificationStatus,
  OperationalStatus,
} from "@/types";
import { INCIDENT_PRIORITY_CONFIG } from "@/config/officer-statuses";

/**
 * Valid operational status transitions enforced across the officer workflow.
 * Prevents arbitrary state jumps that would create inconsistent incident records.
 */
export const ALLOWED_OPERATIONAL_TRANSITIONS: Record<
  OperationalStatus,
  readonly OperationalStatus[]
> = {
  OPEN: ["AWAITING_ASSIGNMENT", "ASSIGNED", "MONITORING", "RESOLVED"],
  AWAITING_ASSIGNMENT: ["ASSIGNED", "MONITORING", "RESOLVED"],
  ASSIGNED: ["RESPONDING", "MONITORING", "AWAITING_ASSIGNMENT", "RESOLVED"],
  RESPONDING: ["MONITORING", "RESOLVED"],
  MONITORING: ["RESPONDING", "AWAITING_ASSIGNMENT", "RESOLVED"],
  RESOLVED: ["MONITORING"],
};

export interface TransitionValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateOperationalTransition(
  incident: Incident,
  nextStatus: OperationalStatus,
  resolutionNote?: string,
): TransitionValidationResult {
  if (incident.operationalStatus === nextStatus) {
    return { valid: true };
  }

  const allowed = ALLOWED_OPERATIONAL_TRANSITIONS[incident.operationalStatus];
  if (!allowed.includes(nextStatus)) {
    return {
      valid: false,
      reason: `Cannot move incident directly from ${incident.operationalStatus} to ${nextStatus}.`,
    };
  }

  if (
    incident.verificationStatus === "REJECTED" &&
    (nextStatus === "ASSIGNED" || nextStatus === "RESPONDING")
  ) {
    return {
      valid: false,
      reason: "Rejected reports cannot be dispatched to active field response.",
    };
  }

  if (nextStatus === "ASSIGNED" && !incident.assignedResponderId) {
    return {
      valid: false,
      reason: "Assign a field responder unit before marking the incident Assigned.",
    };
  }

  if (nextStatus === "RESPONDING" && !incident.assignedResponderId) {
    return {
      valid: false,
      reason: "Assign a field responder unit before moving to Responding.",
    };
  }

  if (nextStatus === "RESOLVED") {
    if (!resolutionNote || resolutionNote.trim().length < 6) {
      return {
        valid: false,
        reason: "Enter a concise resolution note (at least 6 characters) before closing.",
      };
    }
  }

  return { valid: true };
}

export function requiresNoteForVerificationDecision(
  decision: OfficerVerificationStatus,
): boolean {
  return (
    decision === "REJECTED" ||
    decision === "MORE_INFO_REQUIRED" ||
    decision === "UNABLE_TO_VERIFY"
  );
}

export function formatHerdCountLabel(count: HerdCountOption): string {
  switch (count) {
    case "1":
      return "1 elephant";
    case "2_TO_3":
      return "2–3 elephants";
    case "4_TO_6":
      return "4–6 elephants";
    case "7_PLUS":
      return "7+ elephants";
    case "UNKNOWN":
    default:
      return "Count unknown";
  }
}

export function formatMovementLabel(direction: MovementDirection): string {
  switch (direction) {
    case "NORTH":
      return "Moving north";
    case "SOUTH":
      return "Moving south";
    case "EAST":
      return "Moving east";
    case "WEST":
      return "Moving west";
    case "STATIONARY":
      return "Stationary";
    case "UNKNOWN":
    default:
      return "Direction unknown";
  }
}

export function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function filterAndSortIncidents(
  incidents: readonly Incident[],
  filters: IncidentFilters,
): readonly Incident[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const nowMs = Date.now();
  const maxAgeMs =
    filters.dateRange === "LAST_24H"
      ? 24 * 60 * 60 * 1000
      : filters.dateRange === "LAST_7D"
        ? 7 * 24 * 60 * 60 * 1000
        : null;

  const filtered = incidents.filter((inc) => {
    if (normalizedQuery) {
      const searchable = [
        inc.code,
        inc.id,
        inc.title,
        inc.generalLocation,
        inc.districtOrArea,
        ...inc.associatedReportIds,
      ]
        .join(" ")
        .toLowerCase();
      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    if (filters.priority !== "ALL" && inc.priority !== filters.priority) {
      return false;
    }

    if (
      filters.verificationStatus !== "ALL" &&
      inc.verificationStatus !== filters.verificationStatus
    ) {
      return false;
    }

    if (
      filters.operationalStatus !== "ALL" &&
      inc.operationalStatus !== filters.operationalStatus
    ) {
      return false;
    }

    if (
      filters.assignmentFilter === "ASSIGNED" &&
      !inc.assignedResponderId
    ) {
      return false;
    }
    if (
      filters.assignmentFilter === "UNASSIGNED" &&
      Boolean(inc.assignedResponderId)
    ) {
      return false;
    }

    if (
      filters.districtOrArea !== "ALL" &&
      inc.districtOrArea !== filters.districtOrArea
    ) {
      return false;
    }

    if (maxAgeMs !== null) {
      const observedMs = Date.parse(inc.observedAtIso);
      if (!Number.isNaN(observedMs) && nowMs - observedMs > maxAgeMs) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case "OLDEST":
        return Date.parse(a.reportedAtIso) - Date.parse(b.reportedAtIso);
      case "HIGHEST_PRIORITY": {
        const diff =
          INCIDENT_PRIORITY_CONFIG[b.priority as IncidentPriority].rank -
          INCIDENT_PRIORITY_CONFIG[a.priority as IncidentPriority].rank;
        if (diff !== 0) return diff;
        return Date.parse(b.reportedAtIso) - Date.parse(a.reportedAtIso);
      }
      case "RECENTLY_UPDATED":
        return Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso);
      case "MOST_RECENT":
      default:
        return Date.parse(b.reportedAtIso) - Date.parse(a.reportedAtIso);
    }
  });
}

export const DEFAULT_INCIDENT_FILTERS: IncidentFilters = {
  query: "",
  priority: "ALL",
  verificationStatus: "ALL",
  operationalStatus: "ALL",
  assignmentFilter: "ALL",
  districtOrArea: "ALL",
  dateRange: "ALL",
  sortBy: "MOST_RECENT",
};
