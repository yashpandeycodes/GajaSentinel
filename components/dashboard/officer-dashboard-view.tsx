import { FileDown, Plus } from "lucide-react";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { RecentIncidentsPanel } from "@/components/incidents/recent-incidents-panel";
import { CorridorAdvisoryStrip } from "@/components/intelligence/corridor-advisory-strip";
import { GeospatialMapPlaceholder } from "@/components/map/geospatial-map-placeholder";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { SITE_CONFIG } from "@/config/site";
import {
  SAMPLE_ACTIVITY_FEED,
  SAMPLE_CORRIDOR_ADVISORIES,
  SAMPLE_KPI_METRICS,
  SAMPLE_MAP_RESPONDERS,
  SAMPLE_MAP_ZONES,
  SAMPLE_RECENT_INCIDENTS,
} from "@/data/mock/officer-dashboard";

export function OfficerDashboardView() {
  return (
    <div className="space-y-5">
      {/* Editorial Page Header */}
      <header className="flex flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            {SITE_CONFIG.divisionLabel}
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] leading-tight text-foreground">
            Forest Operations Overview
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Coordinating incident verification, corridor risk watch, and field
            responder readiness across active forest sectors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          <SampleDataNotice />
          <button
            type="button"
            disabled
            aria-disabled="true"
            title="Available once reporting workflows are connected"
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium opacity-75 cursor-not-allowed"
          >
            <FileDown className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>Export Brief</span>
          </button>
          <button
            type="button"
            disabled
            aria-disabled="true"
            title="Available once incident dispatch workflow is connected"
            className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium opacity-85 cursor-not-allowed"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Log Incident</span>
          </button>
        </div>
      </header>

      {/* Five Operational KPI Cards */}
      <KpiGrid metrics={SAMPLE_KPI_METRICS} />

      {/* 65% Geospatial Map + 35% Operational Activity Split */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
        <GeospatialMapPlaceholder
          zones={SAMPLE_MAP_ZONES}
          responders={SAMPLE_MAP_RESPONDERS}
        />
        <ActivityFeed events={SAMPLE_ACTIVITY_FEED} />
      </div>

      {/* Supporting Operational Panels */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
        <RecentIncidentsPanel incidents={SAMPLE_RECENT_INCIDENTS} />
        <CorridorAdvisoryStrip advisories={SAMPLE_CORRIDOR_ADVISORIES} />
      </div>
    </div>
  );
}
