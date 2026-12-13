"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Trees,
} from "lucide-react";
import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";

interface AnalyticsResponse {
  success: boolean;
  windowDays: number;
  totals: {
    incidents: number;
    verifiedIncidents: number;
    resolvedIncidents: number;
    reports: number;
    assignments: number;
    completionRatePct: number | null;
    alertDeliveries: number;
    alertAcknowledged: number;
  };
  responseMetrics: {
    avgAcceptMinutes: number | null;
    avgEnRouteToSiteMinutes: number | null;
    avgResolutionMinutes: number | null;
    divisionComparisons: Array<{
      division: string;
      avgArrivalMinutes: number | null;
      sampleSize: number;
    }>;
  };
  monthlyTrends: Array<{
    month: string;
    incidents: number;
    verified: number;
    reports: number;
  }>;
  seasonalPatterns: Array<{
    season: string;
    count: number;
    criticalOrHigh: number;
  }>;
  timeOfDayDistribution: Array<{
    bucket: string;
    count: number;
  }>;
  districtComparison: Array<{
    district: string;
    incidents: number;
    verified: number;
    resolved: number;
    critical: number;
  }>;
  villageTrends: Array<{
    village: string;
    district: string;
    incidentCount: number;
    verifiedCount: number;
    totalElephants: number;
    latestIso: string;
  }>;
  hotspots: Array<{
    id: string;
    label: string;
    district: string;
    latitude: number;
    longitude: number;
    incidentCount: number;
    verifiedCount: number;
    maxRiskWeight: number;
    weight: number;
    latestIso: string;
  }>;
  obstructedRoutes: Array<{
    divisionId: string;
    count: number;
    latestDescription: string;
  }>;
  predictiveOutlook: Array<{
    area: string;
    district: string;
    historicalVerifiedCount: number;
    seasonFactor: string;
    estimatedElevatedLikelihood: string;
    confidenceNote: string;
  }>;
  generatedAt: string;
}

export function HistoricalAnalyticsView({
  scopeLabel,
}: {
  scopeLabel: string;
}) {
  const [windowDays, setWindowDays] = useState<number>(180);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (days: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/analytics?days=${days}`, {
        cache: "no-store",
        credentials: "include",
      });
      const json = (await res.json()) as AnalyticsResponse & { message?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.message ?? "Unable to load historical analytics.");
      }
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load historical analytics.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadAnalytics(windowDays));
  }, [loadAnalytics, windowDays]);

  const handleExportCsv = () => {
    if (!data) return;
    const rows = [
      ["Category", "Name", "Metric1", "Metric2", "Metric3"],
      ...data.districtComparison.map((d) => [
        "District",
        d.district,
        `incidents=${d.incidents}`,
        `verified=${d.verified}`,
        `resolved=${d.resolved}`,
      ]),
      ...data.villageTrends.map((v) => [
        "Village",
        `${v.village} (${v.district})`,
        `incidents=${v.incidentCount}`,
        `verified=${v.verifiedCount}`,
        `elephants=${v.totalElephants}`,
      ]),
      ...data.hotspots.map((h) => [
        "Hotspot",
        `${h.label} (${h.latitude},${h.longitude})`,
        `incidents=${h.incidentCount}`,
        `verified=${h.verifiedCount}`,
        `weight=${h.weight.toFixed(2)}`,
      ]),
    ];
    const csv = rows
      .map((line) =>
        line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gajasentinel-analytics-${windowDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxMonthly = Math.max(
    1,
    ...(data?.monthlyTrends.map((m) => Math.max(m.incidents, m.reports)) ?? [1]),
  );
  const maxTimeBucket = Math.max(
    1,
    ...(data?.timeOfDayDistribution.map((t) => t.count) ?? [1]),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeader
          title={`${scopeLabel} · Historical Intelligence & Conflict Hotspot Analytics`}
          subtitle="PostGIS hotspot density, seasonal patterns, patrol response times, and statistical risk outlook derived from PostgreSQL history."
        />

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics time window"
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            className="gs-surface-recessed rounded-lg px-3 py-2 text-[13px] font-medium text-foreground"
          >
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={180}>Last 180 days</option>
            <option value={365}>Last 365 days</option>
          </select>

          <button
            type="button"
            onClick={() => void loadAnalytics(windowDays)}
            disabled={loading}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data}
            className="gs-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <SurfaceCard elevation="raised" padding="md" className="border-danger/40">
          <p className="text-[13px] text-danger">{error}</p>
        </SurfaceCard>
      )}

      {data && (
        <>
          <KpiGrid
            metrics={[
              {
                id: "incidents-window",
                label: "Incidents in window",
                value: String(data.totals.incidents),
                supportingText: `${data.totals.verifiedIncidents} verified · ${data.totals.resolvedIncidents} resolved`,
                tone: "warning",
                variant: "active-incidents",
                icon: "shield-alert",
              },
              {
                id: "reports-window",
                label: "Citizen reports",
                value: String(data.totals.reports),
                supportingText: `Across ${data.districtComparison.length} districts`,
                tone: "info",
                variant: "pending-verification",
                icon: "users",
              },
              {
                id: "avg-arrival",
                label: "Avg patrol arrival",
                value:
                  data.responseMetrics.avgEnRouteToSiteMinutes !== null
                    ? `${data.responseMetrics.avgEnRouteToSiteMinutes}m`
                    : "N/A",
                supportingText:
                  data.responseMetrics.avgAcceptMinutes !== null
                    ? `Accept avg ${data.responseMetrics.avgAcceptMinutes}m · ${data.totals.completionRatePct ?? 0}% completed`
                    : `${data.totals.assignments} assignments tracked`,
                tone: "success",
                variant: "available-responders",
                icon: "navigation",
              },
              {
                id: "alerts-window",
                label: "Community alerts",
                value: String(data.totals.alertDeliveries),
                supportingText: `${data.totals.alertAcknowledged} acknowledged by residents`,
                tone: "olive",
                variant: "exposed-settlements",
                icon: "clock",
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Monthly Trends */}
            <SurfaceCard elevation="raised" padding="md" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-foreground">
                  Monthly Incident & Sighting Frequency
                </h2>
                <StatusBadge tone="info">PostgreSQL</StatusBadge>
              </div>
              {data.monthlyTrends.length === 0 ? (
                <p className="text-[13px] text-text-muted">
                  No historical sightings recorded in the selected window yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.monthlyTrends.map((m) => (
                    <div key={m.month} className="space-y-1">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-mono font-semibold text-foreground">
                          {m.month}
                        </span>
                        <span className="font-mono text-text-secondary">
                          {m.incidents} incidents ({m.verified} verified) · {m.reports} reports
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{
                            width: `${Math.max(4, Math.round((Math.max(m.incidents, m.reports) / maxMonthly) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            {/* Time of Day & Seasonal Patterns */}
            <SurfaceCard elevation="raised" padding="md" className="space-y-4">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                <h2 className="text-[15px] font-semibold text-foreground">
                  Time-of-Day & Seasonal Corridor Patterns
                </h2>
              </div>

              <div className="space-y-2">
                {data.timeOfDayDistribution.map((item) => (
                  <div key={item.bucket} className="space-y-1">
                    <div className="flex justify-between text-[12px]">
                      <span className="text-foreground">{item.bucket}</span>
                      <span className="font-mono text-text-secondary">{item.count}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
                      <div
                        className="h-full rounded-full bg-warning"
                        style={{
                          width: `${Math.max(5, Math.round((item.count / maxTimeBucket) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {data.seasonalPatterns.length > 0 && (
                <div className="border-t border-border pt-3 grid grid-cols-2 gap-2">
                  {data.seasonalPatterns.map((s) => (
                    <div
                      key={s.season}
                      className="rounded-lg border border-border bg-surface-secondary/50 p-2.5 text-[12px]"
                    >
                      <p className="font-semibold text-foreground">{s.season}</p>
                      <p className="text-text-secondary">
                        {s.count} incidents · {s.criticalOrHigh} high/critical
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Conflict Hotspots */}
            <SurfaceCard elevation="raised" padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-danger" />
                  <h2 className="text-[15px] font-semibold text-foreground">
                    Repeated Conflict Hotspots (Spatial Grid)
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-text-muted">
                  Also visible on Live Map &ldquo;Hotspots&rdquo; layer
                </span>
              </div>

              {data.hotspots.length === 0 ? (
                <p className="text-[13px] text-text-muted">
                  No spatial hotspot clusters computed yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {data.hotspots.slice(0, 12).map((hs) => (
                    <div
                      key={hs.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-secondary/40 p-2.5 text-[12px]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">
                          {hs.label} · {hs.district}
                        </p>
                        <p className="font-mono text-[11px] text-text-muted">
                          {hs.latitude.toFixed(2)}° N, {hs.longitude.toFixed(2)}° E
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusBadge
                          tone={
                            hs.maxRiskWeight >= 4
                              ? "critical"
                              : hs.maxRiskWeight >= 3
                                ? "warning"
                                : "info"
                          }
                        >
                          {hs.incidentCount} incidents ({hs.verifiedCount} verified)
                        </StatusBadge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            {/* District & Division Response Comparison */}
            <SurfaceCard elevation="raised" padding="md" className="space-y-3">
              <div className="flex items-center gap-2">
                <Trees className="h-4 w-4 text-primary" />
                <h2 className="text-[15px] font-semibold text-foreground">
                  District Comparison & Obstructed Corridors
                </h2>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {data.districtComparison.map((d) => (
                  <div
                    key={d.district}
                    className="flex items-center justify-between rounded-lg border border-border bg-surface-secondary/40 px-3 py-2 text-[12px]"
                  >
                    <span className="font-semibold text-foreground">{d.district}</span>
                    <span className="font-mono text-text-secondary">
                      {d.incidents} total · {d.verified} verified · {d.resolved} resolved · {d.critical} urgent
                    </span>
                  </div>
                ))}
              </div>

              {data.obstructedRoutes.length > 0 && (
                <div className="border-t border-border pt-3 space-y-1.5">
                  <p className="text-[12px] font-semibold text-warning flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Frequently Obstructed Patrol Routes (PostGIS)
                  </p>
                  {data.obstructedRoutes.map((obs) => (
                    <p key={obs.divisionId} className="text-[12px] text-text-secondary">
                      <span className="font-semibold text-foreground">{obs.divisionId}</span>:{" "}
                      {obs.count} report(s) · {obs.latestDescription}
                    </p>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>

          {/* Village-level trends & Uncertain Seasonal Risk Outlook */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <SurfaceCard elevation="raised" padding="md" className="space-y-3">
              <h2 className="text-[15px] font-semibold text-foreground">
                Village-Level Incident Trends
              </h2>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {data.villageTrends.map((v) => (
                  <div
                    key={`${v.village}-${v.district}`}
                    className="flex items-center justify-between rounded-lg border border-border bg-surface-secondary/40 px-3 py-2 text-[12px]"
                  >
                    <div>
                      <p className="font-semibold text-foreground">{v.village}</p>
                      <p className="text-[11px] text-text-muted">{v.district}</p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-text-secondary">
                      <p>{v.incidentCount} sightings ({v.verifiedCount} verified)</p>
                      <p>{v.totalElephants} reported elephants</p>
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard elevation="raised" padding="md" className="space-y-3 border-warning/35">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-warning" />
                  <h2 className="text-[15px] font-semibold text-foreground">
                    Seasonal Risk Outlook (Uncertain Estimate)
                  </h2>
                </div>
                <StatusBadge tone="warning">Advisory Only</StatusBadge>
              </div>
              <p className="text-[12px] text-text-secondary">
                Statistical estimates based on historical verified conflict density and seasonal patterns — never deterministic forecasts of exact elephant paths.
              </p>
              <div className="space-y-2">
                {data.predictiveOutlook.map((item) => (
                  <div
                    key={`${item.area}-${item.district}`}
                    className="rounded-lg border border-warning/30 bg-warning/5 p-2.5 text-[12px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {item.area} ({item.district})
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-warning">
                        {item.estimatedElevatedLikelihood}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-text-secondary">
                      {item.seasonFactor} · {item.historicalVerifiedCount} verified historical incident(s)
                    </p>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          </div>
        </>
      )}
    </div>
  );
}
