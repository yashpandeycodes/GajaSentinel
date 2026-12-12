import type { SemanticTone } from "@/config/tokens";
import type {
  EvidenceAssessmentStatus,
  IncidentPriority,
  IncidentSourceType,
  OfficerVerificationStatus,
  OperationalStatus,
  RelatedSightingStatus,
  ReportStatus,
  ResponderAvailabilityStatus,
  VerificationStatus,
} from "@/types";

export interface OfficerStatusMeta {
  label: string;
  shortLabel?: string;
  tone: SemanticTone;
}

/**
 * Provisional priority mapping — aligned to GAJASENTINEL officer workflow
 * until confirmed with backend API enums.
 */
export const INCIDENT_PRIORITY_CONFIG: Record<
  IncidentPriority,
  OfficerStatusMeta & { rank: number }
> = {
  CRITICAL: { label: "Critical", tone: "critical", rank: 5 },
  HIGH: { label: "High", tone: "warning", rank: 4 },
  MODERATE: { label: "Moderate", tone: "olive", rank: 3 },
  LOW: { label: "Low", tone: "success", rank: 2 },
  UNASSESSED: { label: "Unassessed", tone: "neutral", rank: 1 },
};

/**
 * Provisional verification status mapping (kept strictly distinct from operational response progress).
 */
export const OFFICER_VERIFICATION_CONFIG: Record<
  OfficerVerificationStatus,
  OfficerStatusMeta
> = {
  PENDING_REVIEW: { label: "Pending review", tone: "warning" },
  UNDER_REVIEW: { label: "Under review", tone: "info" },
  VERIFIED: { label: "Verified", tone: "success" },
  UNABLE_TO_VERIFY: { label: "Unable to verify", tone: "neutral" },
  MORE_INFO_REQUIRED: {
    label: "More info required",
    shortLabel: "Info needed",
    tone: "warning",
  },
  REJECTED: { label: "Rejected", tone: "critical" },
};

export const OPERATIONAL_STATUS_CONFIG: Record<
  OperationalStatus,
  OfficerStatusMeta
> = {
  OPEN: { label: "Open", tone: "neutral" },
  AWAITING_ASSIGNMENT: {
    label: "Awaiting assignment",
    shortLabel: "Unassigned",
    tone: "warning",
  },
  ASSIGNED: { label: "Assigned", tone: "info" },
  RESPONDING: { label: "Responding", tone: "critical" },
  MONITORING: { label: "Monitoring", tone: "info" },
  RESOLVED: { label: "Resolved", tone: "success" },
};

export const INCIDENT_SOURCE_LABELS: Record<IncidentSourceType, string> = {
  CITIZEN_REPORT: "Citizen sighting",
  OFFICER_LOG: "Officer log",
  PATROL_UNIT: "Patrol report",
  CORRIDOR_WATCH: "Corridor watch",
};

export const EVIDENCE_ASSESSMENT_STATUS_CONFIG: Record<
  EvidenceAssessmentStatus,
  OfficerStatusMeta
> = {
  NOT_REQUESTED: { label: "Not requested", tone: "neutral" },
  QUEUED: { label: "Queued", tone: "info" },
  PROCESSING: { label: "Processing", tone: "info" },
  COMPLETED: { label: "Completed", tone: "success" },
  FAILED: { label: "Failed", tone: "critical" },
  INSUFFICIENT_EVIDENCE: { label: "Insufficient evidence", tone: "warning" },
};

export const RELATED_SIGHTING_STATUS_CONFIG: Record<
  RelatedSightingStatus,
  OfficerStatusMeta
> = {
  SUGGESTED: { label: "Suggested match", tone: "info" },
  CONFIRMED: { label: "Confirmed link", tone: "success" },
  DISMISSED: { label: "Dismissed", tone: "neutral" },
};

export const RESPONDER_AVAILABILITY_CONFIG: Record<
  ResponderAvailabilityStatus,
  OfficerStatusMeta
> = {
  AVAILABLE: { label: "Available", tone: "success" },
  ASSIGNED: { label: "Assigned", tone: "info" },
  RESPONDING: { label: "Responding", tone: "warning" },
  OFF_DUTY: { label: "Off duty", tone: "neutral" },
};

/**
 * Synchronises officer verification/operational decisions back into the
 * citizen-facing report status representation in demo mode.
 */
export function mapOfficerDecisionToCitizenStatus(
  verificationStatus: OfficerVerificationStatus,
  operationalStatus: OperationalStatus,
): { reportStatus: ReportStatus; verificationStatus: VerificationStatus } {
  if (operationalStatus === "RESOLVED") {
    return {
      reportStatus: "RESOLVED",
      verificationStatus: "RESOLVED",
    };
  }

  switch (verificationStatus) {
    case "VERIFIED":
      return { reportStatus: "VERIFIED", verificationStatus: "VERIFIED" };
    case "UNDER_REVIEW":
    case "MORE_INFO_REQUIRED":
      return {
        reportStatus: "UNDER_REVIEW",
        verificationStatus: "UNDER_REVIEW",
      };
    case "UNABLE_TO_VERIFY":
    case "REJECTED":
      return {
        reportStatus: "UNABLE_TO_VERIFY",
        verificationStatus: "UNABLE_TO_VERIFY",
      };
    case "PENDING_REVIEW":
    default:
      return {
        reportStatus: "SUBMITTED",
        verificationStatus: "PENDING_VERIFICATION",
      };
  }
}
