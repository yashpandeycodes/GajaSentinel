import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Send,
  ShieldCheck,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  REPORT_STATUS_CONFIG,
  VERIFICATION_STATUS_CONFIG,
  type StatusPresentation,
} from "@/config/citizen-statuses";
import type { ReportStatus, VerificationStatus } from "@/types";

const STATUS_ICON_MAP = {
  send: Send,
  clock: Clock,
  "check-circle": CheckCircle2,
  "help-circle": HelpCircle,
  "shield-check": ShieldCheck,
} as const;

type ReportStatusBadgeProps =
  | {
      kind: "report";
      status: ReportStatus;
      label: string;
    }
  | {
      kind: "verification";
      status: VerificationStatus;
      label: string;
    };

export function ReportStatusBadge(props: ReportStatusBadgeProps) {
  const presentation: StatusPresentation =
    props.kind === "report"
      ? REPORT_STATUS_CONFIG[props.status]
      : VERIFICATION_STATUS_CONFIG[props.status];

  const Icon = STATUS_ICON_MAP[presentation.icon];

  return (
    <StatusBadge tone={presentation.tone}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{props.label}</span>
    </StatusBadge>
  );
}
