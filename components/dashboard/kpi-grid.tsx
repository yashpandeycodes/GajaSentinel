import type { KpiMetric } from "@/types";
import { KpiCard } from "./kpi-card";

interface KpiGridProps {
  metrics: readonly KpiMetric[];
}

export function KpiGrid({ metrics }: KpiGridProps) {
  return (
    <section aria-label="Operational overview metrics">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {metrics.map((metric) => (
          <KpiCard key={metric.id} metric={metric} />
        ))}
      </div>
    </section>
  );
}
