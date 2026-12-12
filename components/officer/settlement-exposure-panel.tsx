import { Home, Info } from "lucide-react";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import type { SettlementExposure } from "@/types";

interface SettlementExposurePanelProps {
  exposures: readonly SettlementExposure[];
}

export function SettlementExposurePanel({
  exposures,
}: SettlementExposurePanelProps) {
  return (
    <SurfaceCard elevation="raised" padding="md" className="space-y-3.5">
      <SectionHeader
        title="Settlement Exposure"
        subtitle="Provisional proximity buffers · Spatial GIS engine pending"
        action={
          exposures.length > 0 ? (
            <StatusBadge tone="info">{exposures.length} nearby</StatusBadge>
          ) : undefined
        }
      />

      {exposures.length === 0 ? (
        <p className="rounded-xl border border-border-subtle bg-surface-secondary/40 px-3.5 py-3 text-[12px] text-text-secondary">
          No settlement exposure overlay entries are recorded for this incident
          yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {exposures.map((item) => (
            <div
              key={item.id}
              className="gs-surface-soft rounded-xl p-3.5 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Home
                    className="h-3.5 w-3.5 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-[13px] font-semibold text-foreground truncate">
                    {item.settlementName}
                  </p>
                </div>
                <span className="font-mono text-[11px] font-medium text-olive shrink-0">
                  {item.estimatedProximityLabel}
                </span>
              </div>

              <p className="text-[12px] text-text-secondary">
                {item.generalLocation} · {item.exposureAssessment}
              </p>

              <p className="text-[11px] text-text-muted leading-snug">
                {item.uncertaintyNote}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono text-text-muted">
                <span>{item.dataSource}</span>
                <span>{formatShortTimestamp(item.assessedAtIso)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-secondary/50 px-3 py-2 text-[11px] text-text-muted">
        <Info className="h-3.5 w-3.5 text-info shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Proximity alone does not predict wildlife movement direction or
          confirmed household risk.
        </span>
      </div>
    </SurfaceCard>
  );
}
