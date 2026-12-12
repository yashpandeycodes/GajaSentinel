import { ArrowUpRight, MapPin } from "lucide-react";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { SemanticTone } from "@/config/tokens";
import type {
  IncidentSeverity,
  IncidentSource,
  IncidentSummary,
  IncidentVerificationStatus,
} from "@/types";

interface RecentIncidentsPanelProps {
  incidents: readonly IncidentSummary[];
}

const SEVERITY_CONFIG: Record<
  IncidentSeverity,
  { label: string; tone: SemanticTone }
> = {
  critical: { label: "Critical", tone: "critical" },
  high: { label: "High", tone: "warning" },
  moderate: { label: "Moderate", tone: "info" },
  low: { label: "Low", tone: "neutral" },
};

const STATUS_CONFIG: Record<
  IncidentVerificationStatus,
  { label: string; tone: SemanticTone }
> = {
  unverified: { label: "Pending review", tone: "warning" },
  dispatched: { label: "Unit dispatched", tone: "critical" },
  verified: { label: "Verified", tone: "info" },
  contained: { label: "Contained", tone: "success" },
};

const SOURCE_LABELS: Record<IncidentSource, string> = {
  "citizen-report": "Citizen report",
  "ai-analysis": "Evidence analysis",
  "patrol-unit": "Patrol report",
  "field-check": "Field check",
};

export function RecentIncidentsPanel({
  incidents,
}: RecentIncidentsPanelProps) {
  return (
    <SurfaceCard elevation="raised" padding="md" className="flex flex-col h-full">
      <SectionHeader
        title="Recent Incidents"
        subtitle="Active verification and field dispatch queue"
      />

      <div className="mt-4 divide-y divide-border-subtle">
        {incidents.map((incident) => {
          const severity = SEVERITY_CONFIG[incident.severity];
          const status = STATUS_CONFIG[incident.status];

          return (
            <article
              key={incident.id}
              className="py-3.5 first:pt-0 last:pb-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-[12px] font-semibold text-foreground gs-tabular">
                    {incident.code}
                  </span>
                  <StatusBadge tone={severity.tone} showDot>
                    {severity.label}
                  </StatusBadge>
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </div>

                <span className="font-mono text-[11px] text-text-muted gs-tabular">
                  {incident.reportedAtLabel}
                </span>
              </div>

              <h3 className="mt-1.5 text-[14px] font-medium text-foreground">
                {incident.title}
              </h3>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[12px] text-text-secondary">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <MapPin
                      className="h-3.5 w-3.5 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    {incident.sector}
                  </span>
                  <span className="font-mono text-[11px] text-text-muted gs-tabular">
                    {incident.coordinatesLabel}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-text-muted">
                  <span>{SOURCE_LABELS[incident.source]}</span>
                  <span>·</span>
                  <span>{incident.herdEstimate}</span>
                  {incident.assignedUnit && (
                    <>
                      <span>·</span>
                      <span className="font-medium text-primary inline-flex items-center gap-0.5">
                        {incident.assignedUnit}
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </SurfaceCard>
  );
}
