import type { ReactNode } from "react";
import { SurfaceCard } from "@/components/shared/surface-card";

interface ReportSummaryCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  iconContainerClass?: string;
  supportingText?: string;
}

export function ReportSummaryCard({
  label,
  value,
  icon,
  iconContainerClass = "bg-surface-secondary text-olive border-border",
  supportingText,
}: ReportSummaryCardProps) {
  return (
    <SurfaceCard
      elevation="raised"
      padding="md"
      className="flex flex-col justify-between gap-3"
    >
      <div className="flex items-start justify-between gap-2.5">
        <p className="text-[13px] font-medium text-text-secondary leading-snug">
          {label}
        </p>
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${iconContainerClass}`}
        >
          {icon}
        </div>
      </div>

      <div>
        <div className="text-[28px] sm:text-[32px] font-medium tracking-[-0.025em] leading-none text-foreground gs-tabular">
          {value}
        </div>
        {supportingText && (
          <p className="mt-2 text-[12px] text-text-muted leading-snug">
            {supportingText}
          </p>
        )}
      </div>
    </SurfaceCard>
  );
}
