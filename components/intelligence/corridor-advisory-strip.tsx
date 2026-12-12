import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { IntelligenceAdvisory } from "@/types";

interface CorridorAdvisoryStripProps {
  advisories: readonly IntelligenceAdvisory[];
}

export function CorridorAdvisoryStrip({
  advisories,
}: CorridorAdvisoryStripProps) {
  return (
    <SurfaceCard elevation="raised" padding="md" className="flex flex-col h-full">
      <SectionHeader
        title="Corridor Intelligence Advisories"
        subtitle="Advisory pipeline placeholder · Automated scoring deferred"
      />

      <div className="mt-4 grid grid-cols-1 gap-3">
        {advisories.map((advisory) => (
          <div
            key={advisory.id}
            className="gs-surface-soft rounded-xl p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-foreground">
                {advisory.corridorName}
              </span>
              <StatusBadge
                tone={advisory.riskLevel === "high" ? "warning" : "info"}
              >
                {advisory.riskLevel === "high"
                  ? "Elevated watch"
                  : "Moderate watch"}
              </StatusBadge>
            </div>
            <p className="mt-2 text-[13px] text-text-secondary leading-relaxed">
              {advisory.summary}
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-[11px] text-text-muted font-mono">
              <span>{advisory.windowLabel}</span>
              <span>{advisory.confidenceLabel}</span>
            </div>
          </div>
        ))}
      </div>
    </SurfaceCard>
  );
}
