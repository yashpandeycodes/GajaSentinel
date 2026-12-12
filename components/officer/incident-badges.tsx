import {
  AlertCircle,
  AlertTriangle,
  CircleDashed,
  OctagonAlert,
  ShieldCheck,
} from "lucide-react";
import {
  INCIDENT_PRIORITY_CONFIG,
  OFFICER_VERIFICATION_CONFIG,
  OPERATIONAL_STATUS_CONFIG,
  RESPONDER_AVAILABILITY_CONFIG,
} from "@/config/officer-statuses";
import { StatusBadge } from "@/components/shared/status-badge";
import type {
  IncidentPriority,
  OfficerVerificationStatus,
  OperationalStatus,
  ResponderAvailabilityStatus,
} from "@/types";

const PRIORITY_ICON_MAP = {
  CRITICAL: OctagonAlert,
  HIGH: AlertTriangle,
  MODERATE: AlertCircle,
  LOW: ShieldCheck,
  UNASSESSED: CircleDashed,
} as const;

export function PriorityBadge({ priority }: { priority: IncidentPriority }) {
  const cfg = INCIDENT_PRIORITY_CONFIG[priority];
  const Icon = PRIORITY_ICON_MAP[priority];
  return (
    <StatusBadge tone={cfg.tone}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {cfg.label}
    </StatusBadge>
  );
}

export function OfficerVerificationBadge({
  status,
  compact = false,
}: {
  status: OfficerVerificationStatus;
  compact?: boolean;
}) {
  const cfg = OFFICER_VERIFICATION_CONFIG[status];
  return (
    <StatusBadge tone={cfg.tone}>
      {compact && cfg.shortLabel ? cfg.shortLabel : cfg.label}
    </StatusBadge>
  );
}

export function OperationalStatusBadge({
  status,
  compact = false,
}: {
  status: OperationalStatus;
  compact?: boolean;
}) {
  const cfg = OPERATIONAL_STATUS_CONFIG[status];
  return (
    <StatusBadge tone={cfg.tone} showDot>
      {compact && cfg.shortLabel ? cfg.shortLabel : cfg.label}
    </StatusBadge>
  );
}

export function ResponderAvailabilityBadge({
  status,
}: {
  status: ResponderAvailabilityStatus;
}) {
  const cfg = RESPONDER_AVAILABILITY_CONFIG[status];
  return (
    <StatusBadge tone={cfg.tone} showDot>
      {cfg.label}
    </StatusBadge>
  );
}
