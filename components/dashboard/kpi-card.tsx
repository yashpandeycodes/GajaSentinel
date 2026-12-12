import {
  Clock,
  Home,
  Navigation,
  ShieldAlert,
  Users,
} from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { KpiMetric } from "@/types";

const KPI_ICON_MAP = {
  "shield-alert": ShieldAlert,
  clock: Clock,
  navigation: Navigation,
  home: Home,
  users: Users,
} as const;

const ICON_CONTAINER_STYLES: Record<KpiMetric["tone"], string> = {
  critical:
    "bg-[#F9EAEA] text-danger border-[#ECCACA] dark:bg-danger/15 dark:border-danger/30",
  warning:
    "bg-[#F8F0DF] text-warning border-[#EAD7B1] dark:bg-warning/15 dark:border-warning/30",
  success:
    "bg-primary-soft text-primary border-[#CADCCA] dark:border-primary/35 dark:text-[#58C491]",
  info: "bg-[#E9EFF6] text-info border-[#CBD8E8] dark:bg-info/15 dark:border-info/30",
  olive:
    "bg-[#EFF2EC] text-[#526146] border-[#D2DACB] dark:bg-olive/15 dark:border-olive/30 dark:text-[#A3B692]",
  neutral: "bg-surface-secondary text-olive border-border",
};

const VALUE_ACCENT_STYLES: Record<KpiMetric["variant"], string> = {
  "active-incidents": "text-foreground",
  "pending-verification": "text-foreground",
  "available-responders": "text-foreground",
  "exposed-settlements": "text-foreground",
  "citizen-sightings": "text-foreground",
};

interface KpiCardProps {
  metric: KpiMetric;
}

export function KpiCard({ metric }: KpiCardProps) {
  const Icon = KPI_ICON_MAP[metric.icon];
  const showAttentionDot =
    metric.variant === "active-incidents" ||
    metric.variant === "pending-verification";

  return (
    <SurfaceCard
      elevation="raised"
      padding="md"
      className="flex flex-col justify-between gap-4"
    >
      {/* Label + Restrained Icon */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {showAttentionDot && (
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                metric.tone === "critical" ? "bg-danger" : "bg-warning"
              }`}
              aria-hidden="true"
            />
          )}
          <p className="text-[13px] font-medium text-text-secondary leading-snug">
            {metric.label}
          </p>
        </div>
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${ICON_CONTAINER_STYLES[metric.tone]}`}
        >
          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </div>
      </div>

      {/* Prominent Charcoal Metric + Supporting Information */}
      <div>
        <div
          className={`text-[32px] xl:text-[34px] font-medium tracking-[-0.025em] leading-none gs-tabular ${VALUE_ACCENT_STYLES[metric.variant]}`}
        >
          {metric.value}
        </div>
        <p className="mt-2.5 text-[12px] text-text-muted leading-snug">
          {metric.supportingText}
        </p>
      </div>
    </SurfaceCard>
  );
}
