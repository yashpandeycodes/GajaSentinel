import type { SemanticTone } from "@/config/tokens";

export type IncidentSeverity = "critical" | "high" | "moderate" | "low";

export type IncidentVerificationStatus =
  | "unverified"
  | "dispatched"
  | "verified"
  | "contained";

export type IncidentSource =
  | "citizen-report"
  | "patrol-unit"
  | "ai-analysis"
  | "field-check";

export interface IncidentSummary {
  id: string;
  code: string;
  title: string;
  sector: string;
  coordinatesLabel: string;
  herdEstimate: string;
  severity: IncidentSeverity;
  status: IncidentVerificationStatus;
  source: IncidentSource;
  reportedAtLabel: string;
  assignedUnit?: string;
}

export interface ActivityEvent {
  id: string;
  timestampLabel: string;
  title: string;
  detail: string;
  referenceId?: string;
  tone: SemanticTone;
}

export type KpiVisualVariant =
  | "active-incidents"
  | "pending-verification"
  | "available-responders"
  | "exposed-settlements"
  | "citizen-sightings";

export interface KpiMetric {
  id: string;
  label: string;
  value: string;
  supportingText: string;
  tone: SemanticTone;
  variant: KpiVisualVariant;
  icon: "shield-alert" | "clock" | "navigation" | "home" | "users";
}
