import type { SemanticTone } from "@/config/tokens";
import type {
  ReportStatus,
  SafetyAlertSeverity,
  VerificationStatus,
} from "@/types";

export interface StatusPresentation {
  tone: SemanticTone;
  icon: "send" | "clock" | "check-circle" | "help-circle" | "shield-check";
}

export const REPORT_STATUS_CONFIG: Record<ReportStatus, StatusPresentation> = {
  SUBMITTED: { tone: "info", icon: "send" },
  UNDER_REVIEW: { tone: "warning", icon: "clock" },
  VERIFIED: { tone: "success", icon: "check-circle" },
  UNABLE_TO_VERIFY: { tone: "neutral", icon: "help-circle" },
  RESOLVED: { tone: "success", icon: "shield-check" },
};

export const VERIFICATION_STATUS_CONFIG: Record<
  VerificationStatus,
  StatusPresentation
> = {
  PENDING_VERIFICATION: { tone: "warning", icon: "clock" },
  UNDER_REVIEW: { tone: "info", icon: "clock" },
  VERIFIED: { tone: "success", icon: "check-circle" },
  UNABLE_TO_VERIFY: { tone: "neutral", icon: "help-circle" },
  RESOLVED: { tone: "success", icon: "shield-check" },
};

export const ALERT_SEVERITY_CONFIG: Record<
  SafetyAlertSeverity,
  { tone: SemanticTone }
> = {
  HIGH: { tone: "critical" },
  ADVISORY: { tone: "warning" },
  RESOLVED: { tone: "success" },
};
