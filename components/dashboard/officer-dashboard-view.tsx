"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  FileDown,
  Plus,
  Radio,
} from "lucide-react";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { RecentIncidentsPanel } from "@/components/incidents/recent-incidents-panel";
import { CorridorAdvisoryStrip } from "@/components/intelligence/corridor-advisory-strip";
import { GeospatialMapPlaceholder } from "@/components/map/geospatial-map-placeholder";
import { ResponderAvailabilityBadge } from "@/components/officer/incident-badges";
import { LogIncidentModal } from "@/components/officer/log-incident-modal";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { INCIDENT_PRIORITY_CONFIG } from "@/config/officer-statuses";
import { SITE_CONFIG } from "@/config/site";
import {
  SAMPLE_CORRIDOR_ADVISORIES,
  SAMPLE_MAP_RESPONDERS,
  SAMPLE_MAP_ZONES,
} from "@/data/mock/officer-dashboard";
import { useAuth } from "@/hooks/use-auth";
import { useOperations } from "@/hooks/use-operations";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";
import { downloadIncidentBriefFile } from "@/lib/operations/export-brief";
import {
  formatHerdCountLabel,
  formatShortTimestamp,
} from "@/lib/operations/lifecycle";
import type {
  ActivityEvent,
  Incident,
  IncidentSummary,
  IntelligenceAdvisory,
  KpiMetric,
  MapGeofenceOverlay,
  MapObstructionOverlay,
  MapResponderMarker,
  MapZonePlaceholder,
} from "@/types";

function parseWgs84Pair(label?: string): { latitude: number; longitude: number } | null {
  const nums = label?.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  const latitude = Number(nums[0]);
  const longitude = Number(nums[1]);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

function projectCoordsToGrid(label?: string, index = 0) {
  const nums = label?.match(/-?\d+(?:\.\d+)?/g);
  if (nums && nums.length >= 2) {
    const lat = Number(nums[0]);
    const lng = Number(nums[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const leftPercent = Math.min(90, Math.max(10, ((lng - 82.0) / 5.6) * 100));
      const topPercent = Math.min(88, Math.max(12, ((22.6 - lat) / 3.6) * 100));
      return { topPercent, leftPercent };
    }
  }
  return {
    topPercent: 24 + ((index * 17) % 58),
    leftPercent: 20 + ((index * 23) % 62),
  };
}

function mapIncidentToSummary(inc: Incident): IncidentSummary {
  const severity =
    inc.priority === "CRITICAL"
      ? "critical"
      : inc.priority === "HIGH"
        ? "high"
        : inc.priority === "MODERATE"
          ? "moderate"
          : "low";

  const status =
    inc.operationalStatus === "RESOLVED"
      ? "contained"
      : inc.operationalStatus === "ASSIGNED" ||
          inc.operationalStatus === "RESPONDING"
        ? "dispatched"
        : inc.verificationStatus === "VERIFIED"
          ? "verified"
          : "unverified";

  const source =
    inc.sourceType === "CITIZEN_REPORT"
      ? "citizen-report"
      : inc.sourceType === "PATROL_UNIT"
        ? "patrol-unit"
        : inc.sourceType === "CORRIDOR_WATCH"
          ? "ai-analysis"
          : "field-check";

  return {
    id: inc.id,
    code: inc.code,
    title: inc.title,
    sector: `${inc.districtOrArea} · ${inc.generalLocation}`,
    coordinatesLabel: inc.coordinatesLabel ?? "Sector coordinates withheld",
    herdEstimate: formatHerdCountLabel(inc.elephantCount),
    severity,
    status,
    source,
    reportedAtLabel: formatShortTimestamp(inc.reportedAtIso),
    assignedUnit: inc.activeAssignment
      ? `Unit ${inc.activeAssignment.unitCode}`
      : undefined,
  };
}

export function OfficerDashboardView() {
  const { session } = useAuth();
  const realtime = useRealtime();
  const {
    incidents,
    sightings,
    responders,
    events,
    loading,
    error,
    isDemoData,
    createOfficerIncident,
  } = useOperations();

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [postgisGeofences, setPostgisGeofences] = useState<readonly MapGeofenceOverlay[]>([]);

  useEffect(() => {
    if (isDemoData) return;
    let active = true;
    void fetch(API_ENDPOINTS.geo.snapshot, {
      credentials: "include",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          payload: {
            geofences?: Array<{
              id: string;
              name: string;
              center?: { latitude?: number; longitude?: number };
              centerLatitude?: number;
              centerLongitude?: number;
              radiusMeters?: number;
            }>;
          } | null,
        ) => {
          if (!active || !payload?.geofences) return;
          const mapped: MapGeofenceOverlay[] = [];
          for (const g of payload.geofences) {
            const lat = g.center?.latitude ?? g.centerLatitude;
            const lng = g.center?.longitude ?? g.centerLongitude;
            if (typeof lat === "number" && typeof lng === "number") {
              mapped.push({
                id: g.id,
                lat,
                lng,
                name: g.name,
                radiusMeters: g.radiusMeters,
              });
            }
          }
          setPostgisGeofences(mapped);
        },
      )
      .catch(() => {
        // PostGIS geofences optional on overview fallback
      });
    return () => {
      active = false;
    };
  }, [isDemoData]);

  const kpiMetrics: readonly KpiMetric[] = useMemo(() => {
    const activeIncidents = incidents.filter(
      (i) => i.operationalStatus !== "RESOLVED",
    );
    const criticalCount = activeIncidents.filter(
      (i) => i.priority === "CRITICAL",
    ).length;
    const assignedCount = activeIncidents.filter(
      (i) => Boolean(i.assignedResponderId),
    ).length;

    const pendingCount = incidents.filter(
      (i) =>
        i.verificationStatus === "PENDING_REVIEW" ||
        i.verificationStatus === "UNDER_REVIEW" ||
        i.verificationStatus === "MORE_INFO_REQUIRED",
    ).length;

    const availableResponders = responders.filter(
      (r) => r.availability === "AVAILABLE",
    ).length;
    const activeDutyResponders = responders.filter(
      (r) => r.availability !== "OFF_DUTY",
    ).length;

    const settlementNames = new Set<string>();
    activeIncidents.forEach((inc) =>
      inc.settlementExposures.forEach((exp) =>
        settlementNames.add(exp.settlementName),
      ),
    );

    const verifiedSightings = sightings.filter(
      (s) => s.verificationStatus === "VERIFIED",
    ).length;
    const pendingSightings = sightings.filter(
      (s) => s.verificationStatus === "PENDING_REVIEW",
    ).length;

    return [
      {
        id: "kpi-active-incidents",
        label: "Active incidents",
        value: error ? "--" : String(activeIncidents.length).padStart(2, "0"),
        supportingText: error
          ? "Backend unavailable"
          : `${criticalCount} critical · ${assignedCount} assigned to units`,
        tone: "critical",
        variant: "active-incidents",
        icon: "shield-alert",
      },
      {
        id: "kpi-pending-verification",
        label: "Pending verification",
        value: error ? "--" : String(pendingCount).padStart(2, "0"),
        supportingText: error
          ? "Awaiting API connection"
          : "Awaiting officer review & triage",
        tone: "warning",
        variant: "pending-verification",
        icon: "clock",
      },
      {
        id: "kpi-available-responders",
        label: "Available responders",
        value: error ? "--" : String(availableResponders).padStart(2, "0"),
        supportingText: error
          ? "Roster unavailable"
          : `of ${activeDutyResponders} active duty units in division`,
        tone: "success",
        variant: "available-responders",
        icon: "navigation",
      },
      {
        id: "kpi-exposed-settlements",
        label: "Exposed settlements",
        value: error ? "--" : String(settlementNames.size).padStart(2, "0"),
        supportingText: error
          ? "Overlay unavailable"
          : "Provisional proximity buffers active",
        tone: "info",
        variant: "exposed-settlements",
        icon: "home",
      },
      {
        id: "kpi-citizen-sightings",
        label: "Citizen sightings",
        value: error ? "--" : String(sightings.length).padStart(2, "0"),
        supportingText: error
          ? "Reports unavailable"
          : `${verifiedSightings} verified · ${pendingSightings} pending triage`,
        tone: "neutral",
        variant: "citizen-sightings",
        icon: "users",
      },
    ];
  }, [error, incidents, responders, sightings]);

  const prioritizedIncidents = useMemo(() => {
    const sorted = [...incidents]
      .filter((i) => i.operationalStatus !== "RESOLVED")
      .sort((a, b) => {
        const aNeedsReview =
          a.verificationStatus === "PENDING_REVIEW" ||
          a.verificationStatus === "UNDER_REVIEW"
            ? 1
            : 0;
        const bNeedsReview =
          b.verificationStatus === "PENDING_REVIEW" ||
          b.verificationStatus === "UNDER_REVIEW"
            ? 1
            : 0;
        const prioDiff =
          INCIDENT_PRIORITY_CONFIG[b.priority].rank -
          INCIDENT_PRIORITY_CONFIG[a.priority].rank;
        if (prioDiff !== 0) return prioDiff;
        if (bNeedsReview !== aNeedsReview) return bNeedsReview - aNeedsReview;
        return Date.parse(b.reportedAtIso) - Date.parse(a.reportedAtIso);
      });

    return sorted.slice(0, 4).map(mapIncidentToSummary);
  }, [incidents]);

  const attentionIncidents = useMemo(
    () =>
      incidents
        .filter(
          (i) =>
            i.operationalStatus !== "RESOLVED" &&
            (i.verificationStatus === "PENDING_REVIEW" ||
              i.verificationStatus === "UNDER_REVIEW" ||
              i.verificationStatus === "MORE_INFO_REQUIRED" ||
              !i.assignedResponderId),
        )
        .slice(0, 4),
    [incidents],
  );

  const activityFeedEvents: readonly ActivityEvent[] = useMemo(
    () =>
      events.slice(0, 5).map((evt) => ({
        id: evt.id,
        timestampLabel: formatShortTimestamp(evt.timestampIso),
        title: evt.title,
        detail: evt.description,
        referenceId: evt.referenceId,
        tone:
          evt.actorType === "CITIZEN"
            ? "warning"
            : evt.type === "RESPONDER_ASSIGNED" ||
                evt.type === "INCIDENT_RESOLVED"
              ? "success"
              : evt.actorType === "AI_ASSISTANT"
                ? "info"
                : "neutral",
      })),
    [events],
  );

  const handleExportBrief = () => {
    downloadIncidentBriefFile({
      incidents,
      isDemo: isDemoData,
      generatedBy: session?.user.fullName ?? "Forest Officer",
    });
  };

  const mapZones: readonly MapZonePlaceholder[] = useMemo(() => {
    if (isDemoData) return SAMPLE_MAP_ZONES;
    return incidents
      .filter((i) => i.operationalStatus !== "RESOLVED")
      .slice(0, 8)
      .map((inc, idx) => {
        const coords = parseWgs84Pair(inc.coordinatesLabel);
        return {
          id: inc.id,
          code: inc.code,
          name: inc.generalLocation,
          riskLevel:
            inc.priority === "CRITICAL"
              ? "critical"
              : inc.priority === "HIGH"
                ? "elevated"
                : "monitored",
          ...(coords ? coords : {}),
          gridPosition: projectCoordsToGrid(inc.coordinatesLabel, idx),
          activeUnits: inc.assignedResponderId ? 1 : 0,
          recentSightings: inc.associatedReportIds.length || 1,
          settlementsNearby: inc.settlementExposures.length,
        };
      });
  }, [incidents, isDemoData]);

  const mapResponders: readonly MapResponderMarker[] = useMemo(() => {
    if (isDemoData) return SAMPLE_MAP_RESPONDERS;
    return responders.slice(0, 6).map((resp, idx) => {
      const liveLoc = realtime.responderLocations[resp.id];
      const fallbackCoords = parseWgs84Pair(resp.lastKnownSectorLabel);
      const exactCoords = liveLoc
        ? { latitude: liveLoc.latitude, longitude: liveLoc.longitude }
        : fallbackCoords;
      const gridPosition = exactCoords
        ? projectCoordsToGrid(`${exactCoords.latitude}, ${exactCoords.longitude}`, idx)
        : projectCoordsToGrid(resp.lastKnownSectorLabel, idx + 2);
      return {
        id: resp.id,
        callsign: resp.unitCode,
        sector: resp.operationalArea,
        status: resp.availability === "AVAILABLE" ? "available" : "en-route",
        ...(exactCoords ? exactCoords : {}),
        gridPosition,
      };
    });
  }, [isDemoData, realtime.responderLocations, responders]);

  const mapObstructions: readonly MapObstructionOverlay[] = useMemo(
    () =>
      realtime.routeObstructions.map((ob) => ({
        id: ob.eventId,
        lat: ob.latitude,
        lng: ob.longitude,
        severity: ob.severity,
        description: ob.description,
      })),
    [realtime.routeObstructions],
  );

  const corridorAdvisories: readonly IntelligenceAdvisory[] = useMemo(() => {
    if (isDemoData) return SAMPLE_CORRIDOR_ADVISORIES;
    const fromRealtimePlans: IntelligenceAdvisory[] = realtime.aiPlanEvents
      .slice(0, 2)
      .map((plan) => ({
        id: plan.eventId,
        corridorName: `${plan.divisionId} · Reassessment`,
        windowLabel: new Date(plan.timestamp).toLocaleTimeString(),
        confidenceLabel: "Live Reassessment",
        summary: plan.triggerReason,
        riskLevel: "high",
      }));

    const fromIncidents: IntelligenceAdvisory[] = incidents
      .filter(
        (i) =>
          i.operationalStatus !== "RESOLVED" &&
          (i.priority === "CRITICAL" || i.priority === "HIGH" || i.priority === "MODERATE"),
      )
      .slice(0, 3)
      .map((inc) => ({
        id: `adv-${inc.id}`,
        corridorName: `${inc.generalLocation} · ${inc.districtOrArea}`,
        windowLabel: formatShortTimestamp(inc.updatedAtIso),
        confidenceLabel: inc.verificationStatus.replaceAll("_", " "),
        summary: inc.summary,
        riskLevel:
          inc.priority === "CRITICAL" || inc.priority === "HIGH"
            ? "high"
            : "moderate",
      }));

    const combined = [...fromRealtimePlans, ...fromIncidents].slice(0, 3);
    if (combined.length > 0) return combined;

    return [
      {
        id: "corridor-clear",
        corridorName: SITE_CONFIG.divisionLabel,
        windowLabel: "Live status",
        confidenceLabel: "Monitored",
        summary:
          "No active high-risk corridor alerts reported right now. Verified incidents and AI advisories appear here automatically.",
        riskLevel: "moderate",
      },
    ];
  }, [incidents, isDemoData, realtime.aiPlanEvents]);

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
          {isDemoData ? (
            <SampleDataNotice label="Preview · Shared demonstration data" />
          ) : (
            <StatusBadge
              tone={realtime.socketState === "connected" ? "success" : "info"}
              showDot
            >
              {realtime.socketState === "connected"
                ? "Live Operations"
                : `Status: ${realtime.socketState}`}
            </StatusBadge>
          )}
          <button
            type="button"
            disabled={incidents.length === 0}
            onClick={handleExportBrief}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium disabled:opacity-60"
          >
            <FileDown className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>Export Brief</span>
          </button>
          <button
            type="button"
            disabled={Boolean(error)}
            onClick={() => setLogModalOpen(true)}
            className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Log Incident</span>
          </button>
        </div>
      </header>

      {error && (
        <SurfaceCard elevation="raised" padding="md">
          <div className="flex items-start gap-2.5 text-[13px] text-text-secondary">
            <AlertCircle
              className="h-4 w-4 text-warning shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{error.message}</span>
          </div>
        </SurfaceCard>
      )}

      {/* Five Operational KPI Cards */}
      <KpiGrid metrics={kpiMetrics} />

      {/* 65% Geospatial Map + 35% Operational Activity Split */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
        <GeospatialMapPlaceholder
          zones={mapZones}
          responders={mapResponders}
          geofences={postgisGeofences}
          obstructions={mapObstructions}
          liveMapHref="/officer/map"
          resolveIncidentHref={(zoneId) =>
            !isDemoData && incidents.some((inc) => inc.id === zoneId)
              ? `/officer/incidents/${zoneId}`
              : null
          }
          subtitle={
            isDemoData
              ? "Sample division map preview · Demo mode"
              : "Live division overview · Click Open Live Map for full layers, zones, and filters"
          }
        />
        <ActivityFeed events={activityFeedEvents} />
      </div>

      {/* Supporting Operational Panels: Queue & Incidents Requiring Attention */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] items-start">
        <div className="space-y-4">
          <RecentIncidentsPanel
            incidents={prioritizedIncidents}
            loading={loading}
          />
          <CorridorAdvisoryStrip advisories={corridorAdvisories} />
        </div>

        <div className="space-y-4">
          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <SectionHeader
              title="Requiring Officer Attention"
              subtitle="Pending verification or awaiting unit assignment"
              action={
                <Link
                  href="/officer/incidents"
                  className="text-[12px] font-medium text-primary hover:underline inline-flex items-center gap-0.5"
                >
                  <span>Open triage</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              }
            />

            {attentionIncidents.length === 0 ? (
              <p className="rounded-xl border border-border-subtle bg-surface-secondary/50 p-3 text-[12px] text-text-secondary">
                No unverified or unassigned active incidents at this moment.
              </p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {attentionIncidents.map((inc) => (
                  <li key={inc.id} className="py-2.5 first:pt-0 last:pb-0">
                    <Link
                      href={`/officer/incidents/${inc.id}`}
                      className="group flex items-start justify-between gap-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-foreground group-hover:text-primary transition-colors truncate">
                          <span className="font-mono text-[12px] mr-1.5">
                            {inc.code}
                          </span>
                          {inc.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-text-muted truncate">
                          {inc.generalLocation} ·{" "}
                          {inc.verificationStatus.replaceAll("_", " ")}
                        </p>
                      </div>
                      <ArrowUpRight
                        className="h-4 w-4 text-text-muted group-hover:text-primary shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>

          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <SectionHeader
              title="Responder Readiness"
              subtitle="Divisional patrol roster availability"
              action={
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-muted">
                  <Radio className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Roster
                </span>
              }
            />
            <ul className="divide-y divide-border-subtle text-[12px]">
              {responders.slice(0, 4).map((resp) => (
                <li
                  key={resp.id}
                  className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground truncate">
                      <span className="font-mono text-primary mr-1.5">
                        {resp.unitCode}
                      </span>
                      {resp.operationalArea}
                    </p>
                    {resp.currentIncidentCode && (
                      <p className="text-[11px] text-text-muted font-mono">
                        Assigned: {resp.currentIncidentCode}
                      </p>
                    )}
                  </div>
                  <ResponderAvailabilityBadge status={resp.availability} />
                </li>
              ))}
            </ul>
          </SurfaceCard>
        </div>
      </div>

      <LogIncidentModal
        open={logModalOpen}
        isDemo={isDemoData}
        onClose={() => setLogModalOpen(false)}
        onCreateIncident={async (draft) => {
          const res = await createOfficerIncident(draft);
          if (!res.ok) {
            return { ok: false, errorMessage: res.error.message };
          }
          return { ok: true, incident: res.data };
        }}
      />
    </div>
  );
}
