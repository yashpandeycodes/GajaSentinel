"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Filter,
  Layers,
  MapPin,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  X,
} from "lucide-react";
import { OdishaLeafletMap } from "@/components/map/odisha-leaflet-map";
import {
  OfficerVerificationBadge,
  OperationalStatusBadge,
  PriorityBadge,
  ResponderAvailabilityBadge,
} from "@/components/officer/incident-badges";
import { EntityDetailsPanel } from "@/components/officer/map/entity-details-panel";
import { LiveMapCanvas } from "@/components/officer/map/live-map-canvas";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import {
  INCIDENT_PRIORITY_CONFIG,
  OFFICER_VERIFICATION_CONFIG,
  OPERATIONAL_STATUS_CONFIG,
  RESPONDER_AVAILABILITY_CONFIG,
} from "@/config/officer-statuses";
import { useOperations } from "@/hooks/use-operations";
import { useShell } from "@/hooks/use-shell";
import { useRealtime } from "@/providers/realtime-provider";
import {
  buildMergedMapIncidents,
  buildMergedMapResponders,
  classifyDynamicConflictZone,
  computeViewportBounds,
  DEFAULT_MAP_FILTERS,
  DEFAULT_MAP_LAYERS,
  filterMapIncidents,
  isValidCoordinate,
  matchesResponderFilters,
  type GeoCoordinate,
  type GeoSnapshotPayload,
  type MapDateWindowFilter,
  type MapElephantCountFilter,
  type MapFilterState,
  type MapHotspotPoint,
  type MapIncidentViewModel,
  type MapLayerKey,
  type MapLayerVisibility,
  type MapResponderRoute,
  type SelectedMapEntity,
  type SnapshotGeofence,
} from "@/lib/geo/live-map-utils";
import type {
  IncidentPriority,
  OfficerVerificationStatus,
  OperationalStatus,
  ResponderAvailabilityStatus,
} from "@/types";

const LAYER_LABELS: ReadonlyArray<{ key: MapLayerKey; label: string }> = [
  { key: "incidents", label: "Incidents" },
  { key: "responders", label: "Responders" },
  { key: "villages", label: "Villages" },
  { key: "clusters", label: "Clusters" },
  { key: "geofences", label: "Geofences" },
  { key: "obstructions", label: "Obstructions" },
  { key: "hotspots", label: "Hotspots" },
  { key: "routes", label: "Routes" },
  { key: "corridors", label: "Corridors" },
];

export function OfficerLiveMapView() {
  const router = useRouter();
  const {
    incidents: operationsIncidents,
    responders: operationsResponders,
    isDemoData,
    loading: operationsLoading,
    error: operationsError,
    refreshWorkspace,
    updateVerificationStatus,
    assignResponder,
  } = useOperations();
  const realtime = useRealtime();
  const { state: shellState, setSearchQuery } = useShell();

  const [snapshot, setSnapshot] = useState<GeoSnapshotPayload | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [snapshotTick, setSnapshotTick] = useState(0);
  const [layers, setLayers] = useState<MapLayerVisibility>(DEFAULT_MAP_LAYERS);
  const [filters, setFilters] = useState<MapFilterState>(DEFAULT_MAP_FILTERS);
  const [selectedEntity, setSelectedEntity] =
    useState<SelectedMapEntity>(null);
  const [zoom, setZoom] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [mapRenderer, setMapRenderer] = useState<"osm" | "canvas">("osm");
  const [hotspots, setHotspots] = useState<MapHotspotPoint[]>([]);
  const [verifyingIncidentId, setVerifyingIncidentId] = useState<string | null>(null);
  const [assignIncidentId, setAssignIncidentId] = useState<string | null>(null);
  const [selectedResponderId, setSelectedResponderId] = useState<string>("");
  const [assignInstructions, setAssignInstructions] = useState<string>(
    "Proceed to reported sector, verify herd movement, and secure perimeter.",
  );
  const [assigning, setAssigning] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    tone: "success" | "warning" | "critical";
    text: string;
  } | null>(null);

  const effectiveSnapshot = isDemoData ? null : snapshot;
  const effectiveSnapshotError = isDemoData ? null : snapshotError;

  const triggerSnapshotReload = () => {
    if (isDemoData) return;
    setLoadingSnapshot(true);
    setSnapshotTick((prev) => prev + 1);
  };

  useEffect(() => {
    if (isDemoData) return;
    const controller = new AbortController();
    let active = true;

    fetch("/api/v1/geo/snapshot", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const payload = (await res.json().catch(() => null)) as
          | GeoSnapshotPayload
          | null;
        if (!active) return;

        if (!res.ok || !payload?.success) {
          const reason =
            payload?.error ??
            payload?.message ??
            (res.status === 401
              ? "Authentication cookie required by geospatial snapshot API."
              : `Snapshot endpoint returned HTTP ${res.status}.`);
          setSnapshotError(reason);
          setSnapshot(null);
          return;
        }

        setSnapshot(payload);
        setSnapshotError(null);
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        setSnapshotError(
          err instanceof Error
            ? err.message
            : "Unable to reach /api/v1/geo/snapshot.",
        );
      })
      .finally(() => {
        if (active) {
          setLoadingSnapshot(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [isDemoData, snapshotTick]);

  // Lazy non-blocking fetch of hotspot density points from /api/v1/analytics
  useEffect(() => {
    if (isDemoData) return;
    let active = true;

    fetch("/api/v1/analytics", {
      credentials: "include",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((payload: unknown) => {
        if (!active || !payload || typeof payload !== "object") return;
        const record = payload as {
          hotspots?: unknown[];
          analytics?: { hotspots?: unknown[] };
        };
        const rawList = Array.isArray(record.hotspots)
          ? record.hotspots
          : Array.isArray(record.analytics?.hotspots)
            ? record.analytics.hotspots
            : [];

        const parsed: MapHotspotPoint[] = [];
        for (const item of rawList) {
          if (!item || typeof item !== "object") continue;
          const pt = item as {
            id?: string;
            label?: string;
            name?: string;
            latitude?: number;
            longitude?: number;
            lat?: number;
            lng?: number;
            incidentCount?: number;
            count?: number;
            weight?: number;
          };
          const lat = typeof pt.latitude === "number" ? pt.latitude : pt.lat;
          const lng = typeof pt.longitude === "number" ? pt.longitude : pt.lng;
          if (!isValidCoordinate(lat, lng)) continue;
          parsed.push({
            id: pt.id,
            label: pt.label ?? pt.name ?? "Activity hotspot",
            latitude: lat!,
            longitude: lng!,
            incidentCount: pt.incidentCount ?? pt.count ?? 1,
            weight: pt.weight,
          });
        }
        setHotspots(parsed);
      });

    return () => {
      active = false;
    };
  }, [isDemoData, snapshotTick]);

  const mergedIncidents = useMemo(
    () =>
      buildMergedMapIncidents({
        snapshotIncidents: effectiveSnapshot?.incidents ?? [],
        operationsIncidents,
        isDemoData,
      }),
    [effectiveSnapshot?.incidents, operationsIncidents, isDemoData],
  );

  const mergedResponders = useMemo(
    () =>
      buildMergedMapResponders({
        snapshotResponders: effectiveSnapshot?.responders ?? [],
        operationsResponders,
        realtimeLocations: realtime.responderLocations,
        realtimeStatuses: realtime.responderStatuses,
        isDemoData,
      }),
    [
      effectiveSnapshot?.responders,
      operationsResponders,
      realtime.responderLocations,
      realtime.responderStatuses,
      isDemoData,
    ],
  );

  const sectorOptions = useMemo(() => {
    const sectors = new Set<string>();
    for (const inc of mergedIncidents) {
      if (inc.districtOrArea) sectors.add(inc.districtOrArea);
    }
    for (const resp of mergedResponders) {
      if (resp.operationalArea) sectors.add(resp.operationalArea);
    }
    return [...sectors].sort();
  }, [mergedIncidents, mergedResponders]);

  const effectiveQuery = filters.query || shellState.searchQuery;
  const effectiveFilters = useMemo(
    () => ({ ...filters, query: effectiveQuery }),
    [filters, effectiveQuery],
  );

  const filteredIncidents = useMemo(
    () => filterMapIncidents(mergedIncidents, effectiveFilters),
    [mergedIncidents, effectiveFilters],
  );

  const filteredResponders = useMemo(
    () =>
      mergedResponders.filter((resp) =>
        matchesResponderFilters(resp, effectiveFilters),
      ),
    [mergedResponders, effectiveFilters],
  );

  const filteredVillages = useMemo(() => {
    const villages = isDemoData ? [] : (effectiveSnapshot?.villages ?? []);
    const q = effectiveQuery.trim().toLowerCase();
    if (!q) return villages;
    return villages.filter((v) => v.name.toLowerCase().includes(q));
  }, [isDemoData, effectiveSnapshot?.villages, effectiveQuery]);

  const filteredClusters = useMemo(() => {
    if (isDemoData) return [];
    const clusters = effectiveSnapshot?.clusters ?? [];
    if (filteredIncidents.length === mergedIncidents.length) {
      return clusters;
    }
    const activeIds = new Set(filteredIncidents.map((inc) => inc.id));
    return clusters.filter(
      (c) =>
        c.incidentIds.length === 0 ||
        c.incidentIds.some((id) => activeIds.has(id)),
    );
  }, [isDemoData, effectiveSnapshot?.clusters, filteredIncidents, mergedIncidents.length]);

  const visibleObstructions = useMemo(() => {
    if (isDemoData) return [];
    const q = effectiveQuery.trim().toLowerCase();
    if (!q) return realtime.routeObstructions;
    return realtime.routeObstructions.filter((o) =>
      o.description.toLowerCase().includes(q),
    );
  }, [isDemoData, realtime.routeObstructions, effectiveQuery]);

  const activeGeofences = useMemo(
    () => (isDemoData ? [] : (effectiveSnapshot?.geofences ?? [])),
    [isDemoData, effectiveSnapshot?.geofences],
  );

  const dynamicGeofences = useMemo<SnapshotGeofence[]>(() => {
    const baseZones: SnapshotGeofence[] = activeGeofences.filter(
      (zone) =>
        Boolean(zone.center && isValidCoordinate(zone.center.latitude, zone.center.longitude)) ||
        (Boolean(zone.polygonRing) && zone.polygonRing!.length >= 3),
    );

    const dynamicIncidentZones: SnapshotGeofence[] = filteredIncidents
      .filter(
        (inc) =>
          inc.hasValidCoords &&
          inc.latitude !== null &&
          inc.longitude !== null &&
          inc.operationalStatus !== "RESOLVED",
      )
      .map((inc) => {
        const tier = classifyDynamicConflictZone({
          verified: inc.verificationStatus === "VERIFIED",
          priority: inc.priority,
          nearbyVillageCount: inc.settlementExposures.length,
        });
        return {
          id: `dyn-zone-${inc.id}`,
          name: `${inc.code} · ${tier} Zone`,
          divisionId: inc.districtOrArea,
          zoneType: `dynamic_${tier.toLowerCase()}`,
          fenceKind: "circle",
          center: { latitude: inc.latitude!, longitude: inc.longitude! },
          radiusMeters:
            tier === "CRITICAL" ? 2200 : tier === "ALERT" ? 1600 : 1100,
          dynamicZoneLevel: tier,
        };
      });

    return [...baseZones, ...dynamicIncidentZones];
  }, [activeGeofences, filteredIncidents]);

  const effectiveHotspots = useMemo(
    () => (isDemoData ? [] : hotspots),
    [isDemoData, hotspots],
  );

  const responderRoutes = useMemo<MapResponderRoute[]>(() => {
    const routes: MapResponderRoute[] = [];
    for (const resp of filteredResponders) {
      if (
        !resp.hasValidCoords ||
        resp.latitude === null ||
        resp.longitude === null
      ) {
        continue;
      }
      const targetIncident = mergedIncidents.find(
        (inc) =>
          (resp.currentIncidentId && inc.id === resp.currentIncidentId) ||
          inc.assignedResponderId === resp.id,
      );
      if (
        !targetIncident ||
        !targetIncident.hasValidCoords ||
        targetIncident.latitude === null ||
        targetIncident.longitude === null
      ) {
        continue;
      }
      routes.push({
        id: `route-${resp.id}-${targetIncident.id}`,
        responderLabel: resp.unitCode || resp.name,
        incidentLabel: targetIncident.code || targetIncident.title,
        coordinates: [
          [resp.latitude, resp.longitude],
          [targetIncident.latitude, targetIncident.longitude],
        ],
      });
    }
    return routes;
  }, [filteredResponders, mergedIncidents]);

  const viewportBounds = useMemo(() => {
    const coords: GeoCoordinate[] = [];
    if (layers.incidents) {
      for (const inc of filteredIncidents) {
        if (inc.hasValidCoords && inc.latitude !== null && inc.longitude !== null) {
          coords.push({ latitude: inc.latitude, longitude: inc.longitude });
        }
      }
    }
    if (layers.responders) {
      for (const resp of filteredResponders) {
        if (
          resp.hasValidCoords &&
          resp.latitude !== null &&
          resp.longitude !== null
        ) {
          coords.push({ latitude: resp.latitude, longitude: resp.longitude });
        }
      }
    }
    if (layers.villages) {
      for (const village of filteredVillages) {
        if (isValidCoordinate(village.center?.latitude, village.center?.longitude)) {
          coords.push(village.center);
        }
      }
    }
    if (layers.clusters) {
      for (const cluster of filteredClusters) {
        if (
          isValidCoordinate(
            cluster.centroid?.latitude,
            cluster.centroid?.longitude,
          )
        ) {
          coords.push(cluster.centroid);
        }
      }
    }
    if (layers.geofences) {
      for (const fence of dynamicGeofences) {
        if (
          fence.center &&
          isValidCoordinate(fence.center.latitude, fence.center.longitude)
        ) {
          coords.push(fence.center);
        }
        if (fence.polygonRing && fence.polygonRing.length > 0) {
          for (const pt of fence.polygonRing) {
            if (isValidCoordinate(pt.latitude, pt.longitude)) {
              coords.push(pt);
            }
          }
        }
      }
    }
    if (layers.hotspots) {
      for (const spot of effectiveHotspots) {
        if (isValidCoordinate(spot.latitude, spot.longitude)) {
          coords.push({ latitude: spot.latitude, longitude: spot.longitude });
        }
      }
    }
    if (layers.obstructions) {
      for (const obs of visibleObstructions) {
        if (isValidCoordinate(obs.latitude, obs.longitude)) {
          coords.push({ latitude: obs.latitude, longitude: obs.longitude });
        }
      }
    }
    return computeViewportBounds(coords);
  }, [
    layers,
    filteredIncidents,
    filteredResponders,
    filteredVillages,
    filteredClusters,
    dynamicGeofences,
    effectiveHotspots,
    visibleObstructions,
  ]);

  const focusCoord = useMemo<GeoCoordinate | null>(() => {
    if (!selectedEntity) return null;
    if (selectedEntity.kind === "incident") {
      const inc = mergedIncidents.find((i) => i.id === selectedEntity.id);
      return inc?.hasValidCoords && inc.latitude !== null && inc.longitude !== null
        ? { latitude: inc.latitude, longitude: inc.longitude }
        : null;
    }
    if (selectedEntity.kind === "responder") {
      const resp = mergedResponders.find((r) => r.id === selectedEntity.id);
      return resp?.hasValidCoords &&
        resp.latitude !== null &&
        resp.longitude !== null
        ? { latitude: resp.latitude, longitude: resp.longitude }
        : null;
    }
    if (selectedEntity.kind === "village") {
      const v = filteredVillages.find((item) => item.id === selectedEntity.id);
      return v && isValidCoordinate(v.center.latitude, v.center.longitude)
        ? v.center
        : null;
    }
    if (selectedEntity.kind === "cluster") {
      const c = filteredClusters.find((item) => item.id === selectedEntity.id);
      return c && isValidCoordinate(c.centroid.latitude, c.centroid.longitude)
        ? c.centroid
        : null;
    }
    if (selectedEntity.kind === "geofence") {
      const g = dynamicGeofences.find((item) => item.id === selectedEntity.id);
      if (g?.center && isValidCoordinate(g.center.latitude, g.center.longitude)) {
        return g.center;
      }
      if (g?.polygonRing && g.polygonRing.length > 0) {
        const validPts = g.polygonRing.filter((pt) =>
          isValidCoordinate(pt.latitude, pt.longitude),
        );
        if (validPts.length > 0) {
          const latSum = validPts.reduce((acc, pt) => acc + pt.latitude, 0);
          const lngSum = validPts.reduce((acc, pt) => acc + pt.longitude, 0);
          return {
            latitude: latSum / validPts.length,
            longitude: lngSum / validPts.length,
          };
        }
      }
      return null;
    }
    const obs = visibleObstructions.find(
      (item) => item.eventId === selectedEntity.id,
    );
    return obs && isValidCoordinate(obs.latitude, obs.longitude)
      ? { latitude: obs.latitude, longitude: obs.longitude }
      : null;
  }, [
    selectedEntity,
    mergedIncidents,
    mergedResponders,
    filteredVillages,
    filteredClusters,
    dynamicGeofences,
    visibleObstructions,
  ]);

  const totalPlottedCount = useMemo(() => {
    let count = 0;
    if (layers.incidents) {
      count += filteredIncidents.filter((i) => i.hasValidCoords).length;
    }
    if (layers.responders) {
      count += filteredResponders.filter((r) => r.hasValidCoords).length;
    }
    if (layers.villages) count += filteredVillages.length;
    if (layers.clusters) count += filteredClusters.length;
    if (layers.geofences) count += dynamicGeofences.length;
    if (layers.obstructions) count += visibleObstructions.length;
    if (layers.hotspots) count += effectiveHotspots.length;
    if (layers.routes) count += responderRoutes.length;
    return count;
  }, [
    layers,
    filteredIncidents,
    filteredResponders,
    filteredVillages,
    filteredClusters,
    dynamicGeofences,
    visibleObstructions,
    effectiveHotspots,
    responderRoutes,
  ]);

  const hasActiveFilters = useMemo(
    () =>
      effectiveFilters.query.trim() !== "" ||
      effectiveFilters.priority !== "ALL" ||
      effectiveFilters.verificationStatus !== "ALL" ||
      effectiveFilters.operationalStatus !== "ALL" ||
      effectiveFilters.assignment !== "ALL" ||
      effectiveFilters.responderAvailability !== "ALL" ||
      effectiveFilters.sector !== "ALL" ||
      (effectiveFilters.dateWindow ?? "ALL") !== "ALL" ||
      (effectiveFilters.minElephantCount ?? "ALL") !== "ALL",
    [effectiveFilters],
  );

  const layerCounts: Record<MapLayerKey, number> = {
    incidents: filteredIncidents.filter((i) => i.hasValidCoords).length,
    responders: filteredResponders.filter((r) => r.hasValidCoords).length,
    villages: filteredVillages.length,
    clusters: filteredClusters.length,
    geofences: dynamicGeofences.length,
    obstructions: visibleObstructions.length,
    hotspots: effectiveHotspots.length,
    routes: responderRoutes.length,
    corridors: 3,
  };

  const toggleLayer = (key: MapLayerKey) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectQueueIncident = (id: string, hasCoords: boolean) => {
    setSelectedEntity({ kind: "incident", id });
    if (hasCoords) {
      setZoom((prev) => (prev < 1.35 ? 1.35 : prev));
    } else {
      setZoom(1);
    }
  };

  const handleRefreshAll = async () => {
    triggerSnapshotReload();
    await refreshWorkspace();
  };

  const handleQuickVerify = async (incidentId: string) => {
    setVerifyingIncidentId(incidentId);
    setActionBanner(null);
    try {
      const res = await updateVerificationStatus({
        incidentId,
        verificationStatus: "VERIFIED",
        note: "Quick verified from Division Operations Map.",
      });
      if (!res.ok) {
        setActionBanner({ tone: "critical", text: res.error.message });
        return;
      }
      setActionBanner({
        tone: "success",
        text: `Incident ${res.data.code} verified and dynamic zone elevated.`,
      });
      triggerSnapshotReload();
    } finally {
      setVerifyingIncidentId(null);
    }
  };

  const handleOpenAssign = (incidentId: string) => {
    setAssignIncidentId(incidentId);
    const firstAvailable =
      mergedResponders.find((r) => r.availability === "AVAILABLE") ??
      mergedResponders[0];
    setSelectedResponderId(firstAvailable?.id ?? "");
    setActionBanner(null);
  };

  const handleSubmitAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignIncidentId || !selectedResponderId) return;
    setAssigning(true);
    setActionBanner(null);
    try {
      const res = await assignResponder({
        incidentId: assignIncidentId,
        responderId: selectedResponderId,
        instructions: assignInstructions.trim(),
      });
      if (!res.ok) {
        setActionBanner({ tone: "critical", text: res.error.message });
        return;
      }
      setActionBanner({
        tone: "success",
        text: `Dispatched responder to ${res.data.code}.`,
      });
      setAssignIncidentId(null);
      triggerSnapshotReload();
    } finally {
      setAssigning(false);
    }
  };

  const handlePrefillAlert = (incident: MapIncidentViewModel) => {
    const params = new URLSearchParams({
      incidentId: incident.id,
      locality: incident.generalLocation,
      priority: incident.priority,
    });
    router.push(`/officer/alerts?${params.toString()}`);
  };

  const divisionLabel =
    effectiveSnapshot?.divisionId ?? realtime.divisionId ?? "Odisha Operations";

  const availableRespondersCount = mergedResponders.filter(
    (r) => r.availability === "AVAILABLE",
  ).length;

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <header className="flex flex-col gap-3 border-b border-border pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-primary">
            Geospatial Intelligence · {divisionLabel}
          </p>
          <h1 className="mt-1 text-[26px] sm:text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Division Operations Map
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary">
            PostGIS spatial snapshot, settlement proximity, active responder
            telemetry, and synchronized incident queue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoData ? (
            <SampleDataNotice label="Demo Mode · Sample map coordinates (live telemetry off)" />
          ) : realtime.socketState === "connected" ? (
            <StatusBadge tone="success" showDot>
              Socket.IO Connected
            </StatusBadge>
          ) : realtime.socketState === "degraded" ? (
            <StatusBadge tone="warning" showDot>
              Stream degraded / reconnecting
            </StatusBadge>
          ) : realtime.socketState === "offline" ? (
            <StatusBadge tone="critical" showDot>
              Stream offline
            </StatusBadge>
          ) : (
            <StatusBadge tone="neutral" showDot>
              Stream standby
            </StatusBadge>
          )}

          {!isDemoData && effectiveSnapshot?.timestamp && (
            <span className="text-[11px] font-mono text-text-muted gs-tabular">
              Snapshot {new Date(effectiveSnapshot.timestamp).toLocaleTimeString()}
            </span>
          )}

          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={loadingSnapshot || operationsLoading}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                loadingSnapshot || operationsLoading ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </header>

      {/* Honest Error Notice for Operations / Snapshot when Non-Demo */}
      {!isDemoData && (operationsError || effectiveSnapshotError) && (
        <SurfaceCard elevation="soft" padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-start gap-2 text-text-secondary">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 text-warning shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium text-foreground">
                  Partial live geospatial connectivity
                </p>
                <p>
                  {effectiveSnapshotError ??
                    operationsError?.message ??
                    "Backend services returned an unavailable state."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              className="gs-btn-secondary rounded-lg px-2.5 py-1 text-[12px] font-medium"
            >
              Retry
            </button>
          </div>
        </SurfaceCard>
      )}

      {/* Compact Operational Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Incidents (filtered)</p>
          <p className="mt-0.5 text-[16px] font-semibold text-foreground gs-tabular">
            {filteredIncidents.length}
            <span className="ml-1 text-[11px] font-normal text-text-secondary">
              ({layerCounts.incidents} plotted)
            </span>
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Responders available</p>
          <p className="mt-0.5 text-[16px] font-semibold text-foreground gs-tabular">
            {availableRespondersCount}
            <span className="ml-1 text-[11px] font-normal text-text-secondary">
              / {mergedResponders.length}
            </span>
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Villages mapped</p>
          <p className="mt-0.5 text-[16px] font-semibold text-foreground gs-tabular">
            {isDemoData ? "N/A (Demo)" : layerCounts.villages}
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Spatial clusters</p>
          <p className="mt-0.5 text-[16px] font-semibold text-foreground gs-tabular">
            {isDemoData ? "N/A (Demo)" : layerCounts.clusters}
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Active geofences</p>
          <p className="mt-0.5 text-[16px] font-semibold text-foreground gs-tabular">
            {isDemoData ? "N/A (Demo)" : layerCounts.geofences}
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Route obstructions</p>
          <p className="mt-0.5 text-[16px] font-semibold text-foreground gs-tabular">
            {visibleObstructions.length}
          </p>
        </div>
      </div>

      {/* Search, Filters & Layer Controls */}
      <SurfaceCard elevation="raised" padding="sm" className="space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={effectiveQuery}
              onChange={(e) => {
                const nextValue = e.target.value;
                if (shellState.searchQuery && nextValue !== shellState.searchQuery) {
                  setSearchQuery("");
                }
                setFilters((prev) => ({ ...prev, query: nextValue }));
              }}
              placeholder="Search code, village, sector, or unit..."
              aria-label="Search geographic features"
              className="gs-surface-recessed h-9 w-full rounded-xl pl-9 pr-3 text-[13px] text-foreground placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* Layer Visibility Controls & Map Renderer Toggle */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Map renderer"
              className="gs-surface-recessed mr-1 inline-flex items-center gap-0.5 rounded-lg p-0.5"
            >
              <button
                type="button"
                onClick={() => setMapRenderer("osm")}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  mapRenderer === "osm"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                Odisha OSM
              </button>
              <button
                type="button"
                onClick={() => setMapRenderer("canvas")}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  mapRenderer === "canvas"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                Tactical Grid
              </button>
            </div>
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-text-secondary">
              <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Layers:
            </span>
            {LAYER_LABELS.map((layer) => {
              const enabled = layers[layer.key];
              return (
                <button
                  key={layer.key}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => toggleLayer(layer.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    enabled
                      ? "border-primary/35 bg-primary-soft text-primary"
                      : "border-border bg-surface text-text-secondary hover:text-foreground"
                  }`}
                >
                  <span>{layer.label}</span>
                  <span className="font-mono text-[10px] opacity-80 gs-tabular">
                    {layerCounts[layer.key]}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              aria-expanded={showFilters}
              onClick={() => setShowFilters((prev) => !prev)}
              className="gs-btn-secondary ml-1 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
            >
              <Filter className="h-3 w-3" aria-hidden="true" />
              Filters
              {hasActiveFilters && (
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              )}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setFilters(DEFAULT_MAP_FILTERS);
                  if (shellState.searchQuery) setSearchQuery("");
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary-soft"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Expandable Geographic Filter Grid */}
        {showFilters && (
          <div className="grid grid-cols-1 gap-2 border-t border-border pt-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <select
              aria-label="Filter by priority"
              value={filters.priority}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  priority: e.target.value as "ALL" | IncidentPriority,
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All priorities</option>
              {(
                Object.keys(INCIDENT_PRIORITY_CONFIG) as IncidentPriority[]
              ).map((key) => (
                <option key={key} value={key}>
                  {INCIDENT_PRIORITY_CONFIG[key].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by verification status"
              value={filters.verificationStatus}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  verificationStatus: e.target.value as
                    | "ALL"
                    | OfficerVerificationStatus,
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All verification</option>
              {(
                Object.keys(
                  OFFICER_VERIFICATION_CONFIG,
                ) as OfficerVerificationStatus[]
              ).map((key) => (
                <option key={key} value={key}>
                  {OFFICER_VERIFICATION_CONFIG[key].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by operational status"
              value={filters.operationalStatus}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  operationalStatus: e.target.value as
                    | "ALL"
                    | OperationalStatus,
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All operational</option>
              {(
                Object.keys(OPERATIONAL_STATUS_CONFIG) as OperationalStatus[]
              ).map((key) => (
                <option key={key} value={key}>
                  {OPERATIONAL_STATUS_CONFIG[key].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by assignment"
              value={filters.assignment}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  assignment: e.target.value as
                    | "ALL"
                    | "ASSIGNED"
                    | "UNASSIGNED",
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All assignments</option>
              <option value="ASSIGNED">Assigned only</option>
              <option value="UNASSIGNED">Unassigned only</option>
            </select>

            <select
              aria-label="Filter by responder availability"
              value={filters.responderAvailability}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  responderAvailability: e.target.value as
                    | "ALL"
                    | ResponderAvailabilityStatus,
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All responder status</option>
              {(
                Object.keys(
                  RESPONDER_AVAILABILITY_CONFIG,
                ) as ResponderAvailabilityStatus[]
              ).map((key) => (
                <option key={key} value={key}>
                  {RESPONDER_AVAILABILITY_CONFIG[key].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by operational sector"
              value={filters.sector}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, sector: e.target.value }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All sectors</option>
              {sectorOptions.map((sector) => (
                <option key={sector} value={sector}>
                  {sector}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by date window"
              value={filters.dateWindow ?? "ALL"}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  dateWindow: e.target.value as MapDateWindowFilter,
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All dates</option>
              <option value="LAST_24H">Last 24 hours</option>
              <option value="LAST_7D">Last 7 days</option>
              <option value="LAST_30D">Last 30 days</option>
            </select>

            <select
              aria-label="Filter by herd size"
              value={filters.minElephantCount ?? "ALL"}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  minElephantCount: e.target.value as MapElephantCountFilter,
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">Any herd size</option>
              <option value="2_PLUS">2+ elephants</option>
              <option value="5_PLUS">5+ elephants</option>
            </select>
          </div>
        )}
      </SurfaceCard>

      {/* Main Split: 68% Interactive Map + Entity Details | 32% Synchronized Queue & Telemetry */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,68fr)_minmax(0,32fr)]">
        <div className="min-w-0 space-y-4">
          {mapRenderer === "osm" ? (
            <div className="relative">
              <OdishaLeafletMap
                heightClass="h-[460px]"
                center={[viewportBounds.centerLat, viewportBounds.centerLng]}
                zoom={9}
                incidents={
                  layers.incidents
                    ? filteredIncidents
                        .filter((inc) => inc.hasValidCoords && inc.latitude !== null && inc.longitude !== null)
                        .map((inc) => ({
                          id: inc.id,
                          lat: inc.latitude!,
                          lng: inc.longitude!,
                          label: inc.code || inc.generalLocation || inc.title,
                          riskLevel:
                            inc.priority === "CRITICAL" ||
                            inc.priority === "HIGH" ||
                            inc.priority === "MODERATE"
                              ? inc.priority
                              : "LOW",
                          selected:
                            selectedEntity?.kind === "incident" &&
                            selectedEntity.id === inc.id,
                          onClick: () =>
                            setSelectedEntity({ kind: "incident", id: inc.id }),
                        }))
                    : []
                }
                responders={
                  layers.responders
                    ? filteredResponders
                        .filter((resp) => resp.hasValidCoords && resp.latitude !== null && resp.longitude !== null)
                        .map((resp) => ({
                          id: resp.id,
                          lat: resp.latitude!,
                          lng: resp.longitude!,
                          label: resp.unitCode || resp.name,
                          isLive: resp.telemetrySource === "socket",
                          selected:
                            selectedEntity?.kind === "responder" &&
                            selectedEntity.id === resp.id,
                          onClick: () =>
                            setSelectedEntity({ kind: "responder", id: resp.id }),
                        }))
                    : []
                }
                geofences={
                  layers.geofences
                    ? dynamicGeofences.map((zone) => ({
                        id: zone.id,
                        lat: zone.center?.latitude,
                        lng: zone.center?.longitude,
                        name: zone.name,
                        radiusMeters: zone.radiusMeters,
                        polygonRing: zone.polygonRing,
                        zoneType: zone.zoneType,
                        dynamicLevel: zone.dynamicZoneLevel,
                        selected:
                          selectedEntity?.kind === "geofence" &&
                          selectedEntity.id === zone.id,
                      }))
                    : []
                }
                villages={
                  layers.villages
                    ? filteredVillages.map((v) => ({
                        id: v.id,
                        name: v.name,
                        lat: v.center.latitude,
                        lng: v.center.longitude,
                        population: v.population,
                        selected:
                          selectedEntity?.kind === "village" &&
                          selectedEntity.id === v.id,
                      }))
                    : []
                }
                clusters={
                  layers.clusters
                    ? filteredClusters.map((c) => ({
                        id: c.id,
                        lat: c.centroid.latitude,
                        lng: c.centroid.longitude,
                        radiusMeters: c.radiusMeters,
                        incidentCount: c.incidentCount,
                        verifiedCount: c.verifiedCount,
                        status: c.status,
                        selected:
                          selectedEntity?.kind === "cluster" &&
                          selectedEntity.id === c.id,
                      }))
                    : []
                }
                hotspots={layers.hotspots ? effectiveHotspots : []}
                responderRoutes={layers.routes ? responderRoutes : []}
                showCorridors={layers.corridors}
                onSelectEntity={setSelectedEntity}
                obstructions={
                  layers.obstructions
                    ? visibleObstructions.map((ob) => ({
                        id: ob.eventId,
                        lat: ob.latitude,
                        lng: ob.longitude,
                        severity: ob.severity,
                        description: ob.description,
                        selected:
                          selectedEntity?.kind === "obstruction" &&
                          selectedEntity.id === ob.eventId,
                      }))
                    : []
                }
                focusTarget={
                  focusCoord
                    ? {
                        lat: focusCoord.latitude,
                        lng: focusCoord.longitude,
                        zoom: 11,
                      }
                    : null
                }
              />

              <div className="gs-floating pointer-events-none absolute left-14 top-3 z-[400] hidden sm:flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-text-secondary">
                <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>WGS84 Odisha Sector · OpenStreetMap ({totalPlottedCount} plotted)</span>
              </div>

              {loadingSnapshot ? (
                <div className="gs-floating pointer-events-none absolute bottom-3 right-3 z-[400] rounded-md px-2.5 py-1 text-[11px] text-text-secondary">
                  Refreshing coordinates...
                </div>
              ) : null}
            </div>
          ) : (
            <LiveMapCanvas
              bounds={viewportBounds}
              layers={layers}
              incidents={filteredIncidents}
              responders={filteredResponders}
              villages={filteredVillages}
              clusters={filteredClusters}
              geofences={dynamicGeofences}
              obstructions={visibleObstructions}
              hotspots={effectiveHotspots}
              responderRoutes={responderRoutes}
              selectedEntity={selectedEntity}
              onSelectEntity={(entity) => {
                setSelectedEntity(entity);
                if (entity) {
                  setZoom((prev) => (prev < 1.25 ? 1.25 : prev));
                }
              }}
              zoom={zoom}
              focusCoord={focusCoord}
              onZoomIn={() =>
                setZoom((prev) => Math.min(1.85, Number((prev + 0.25).toFixed(2))))
              }
              onZoomOut={() =>
                setZoom((prev) => Math.max(1, Number((prev - 0.25).toFixed(2))))
              }
              onResetView={() => {
                setZoom(1);
                setSelectedEntity(null);
              }}
              onFocusSelected={() => {
                if (focusCoord) {
                  setZoom((prev) => (prev < 1.45 ? 1.45 : prev));
                }
              }}
              loadingSnapshot={loadingSnapshot}
              snapshotError={effectiveSnapshotError}
              onRetrySnapshot={triggerSnapshotReload}
              isDemoData={isDemoData}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={() => setFilters(DEFAULT_MAP_FILTERS)}
              totalPlottedCount={totalPlottedCount}
            />
          )}

          {actionBanner && (
            <SurfaceCard elevation="soft" padding="sm">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <CheckCircle2
                    className={`h-4 w-4 ${
                      actionBanner.tone === "critical"
                        ? "text-danger"
                        : actionBanner.tone === "warning"
                          ? "text-warning"
                          : "text-primary"
                    }`}
                    aria-hidden="true"
                  />
                  {actionBanner.text}
                </span>
                <button
                  type="button"
                  onClick={() => setActionBanner(null)}
                  className="text-text-muted hover:text-foreground"
                  aria-label="Dismiss notification"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </SurfaceCard>
          )}

          {assignIncidentId && (
            <SurfaceCard elevation="raised" padding="md">
              <form
                onSubmit={(e) => void handleSubmitAssign(e)}
                className="space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-foreground">
                    Inline Patrol Dispatch
                  </p>
                  <button
                    type="button"
                    onClick={() => setAssignIncidentId(null)}
                    className="rounded-lg p-1 text-text-muted hover:text-foreground"
                    aria-label="Close dispatch form"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label="Select responder unit"
                    value={selectedResponderId}
                    onChange={(e) => setSelectedResponderId(e.target.value)}
                    className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
                  >
                    {mergedResponders.map((resp) => (
                      <option key={resp.id} value={resp.id}>
                        {resp.unitCode} · {resp.name} ({resp.availability})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="Dispatch instructions"
                    value={assignInstructions}
                    onChange={(e) => setAssignInstructions(e.target.value)}
                    placeholder="Dispatch instructions..."
                    className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] text-foreground"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={assigning || !selectedResponderId}
                    className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {assigning ? "Dispatching..." : "Confirm Dispatch"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignIncidentId(null)}
                    className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </SurfaceCard>
          )}

          <EntityDetailsPanel
            selectedEntity={selectedEntity}
            incidents={mergedIncidents}
            responders={mergedResponders}
            villages={filteredVillages}
            clusters={filteredClusters}
            geofences={dynamicGeofences}
            obstructions={visibleObstructions}
            onSelectEntity={setSelectedEntity}
            onFocusOnMap={() => {
              if (focusCoord) {
                setZoom((prev) => (prev < 1.45 ? 1.45 : prev));
              }
            }}
            onClose={() => setSelectedEntity(null)}
            onQuickVerify={handleQuickVerify}
            onOpenAssign={handleOpenAssign}
            onPrefillAlert={handlePrefillAlert}
            verifyingIncidentId={verifyingIncidentId}
          />
        </div>

        {/* Right Panel: Synchronized Incident Queue + Responder Roster */}
        <div className="min-w-0 space-y-4">
          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold text-foreground">
                  Incident Queue
                </h2>
                <p className="text-[11px] text-text-secondary">
                  Select an incident to synchronize map focus and details
                </p>
              </div>
              <Link
                href="/officer/incidents"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:text-primary-hover shrink-0"
              >
                All incidents
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {filteredIncidents.length === 0 ? (
              <div className="gs-surface-soft rounded-xl p-4 text-center text-[12px] text-text-secondary">
                {hasActiveFilters
                  ? "No incidents match your current search or filter selection."
                  : "No incidents recorded in this workspace yet."}
              </div>
            ) : (
              <ul className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                {filteredIncidents.map((inc) => {
                  const isSelected =
                    selectedEntity?.kind === "incident" &&
                    selectedEntity.id === inc.id;
                  return (
                    <li key={inc.id}>
                      <button
                        type="button"
                        onClick={() =>
                          handleSelectQueueIncident(inc.id, inc.hasValidCoords)
                        }
                        aria-current={isSelected ? "true" : undefined}
                        className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                          isSelected
                            ? "border-primary bg-primary-soft/55"
                            : "border-border bg-surface hover:bg-surface-soft"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-primary">
                            {inc.code}
                          </span>
                          <PriorityBadge priority={inc.priority} />
                        </div>
                        <p className="mt-1 text-[13px] font-medium text-foreground leading-snug line-clamp-2">
                          {inc.title}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-text-secondary">
                          <span className="inline-flex items-center gap-1 truncate max-w-[190px]">
                            <MapPin
                              className="h-3 w-3 text-text-muted shrink-0"
                              aria-hidden="true"
                            />
                            {inc.generalLocation}
                          </span>
                          {!inc.hasValidCoords && (
                            <span className="rounded bg-surface-secondary px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                              No GPS fix
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <OfficerVerificationBadge
                            status={inc.verificationStatus}
                            compact
                          />
                          <OperationalStatusBadge
                            status={inc.operationalStatus}
                            compact
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </SurfaceCard>

          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-foreground">
                  Responder Units
                </h2>
                <p className="text-[11px] text-text-secondary">
                  Telemetry freshness and operational posture
                </p>
              </div>
              <Link
                href="/officer/responders"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:text-primary-hover shrink-0"
              >
                Roster
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {filteredResponders.length === 0 ? (
              <div className="gs-surface-soft rounded-xl p-3 text-center text-[12px] text-text-secondary">
                No responders match the active filters.
              </div>
            ) : (
              <ul className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {filteredResponders.map((resp) => {
                  const isSelected =
                    selectedEntity?.kind === "responder" &&
                    selectedEntity.id === resp.id;
                  return (
                    <li key={resp.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEntity({ kind: "responder", id: resp.id });
                          if (resp.hasValidCoords) {
                            setZoom((prev) => (prev < 1.35 ? 1.35 : prev));
                          }
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-left transition-colors ${
                          isSelected
                            ? "border-primary bg-primary-soft/55"
                            : "border-border bg-surface hover:bg-surface-soft"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-semibold text-foreground">
                            <Radio
                              className="h-3.5 w-3.5 text-primary shrink-0"
                              aria-hidden="true"
                            />
                            {resp.unitCode}
                          </span>
                          <ResponderAvailabilityBadge status={resp.availability} />
                        </div>
                        <p className="mt-0.5 text-[12px] text-foreground truncate">
                          {resp.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-text-secondary">
                          <span>{resp.operationalArea}</span>
                          <span className="gs-tabular">
                            {resp.telemetryAgeLabel}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {!isDemoData && realtime.geofenceTransitions.length > 0 && (
              <div className="border-t border-border pt-2.5 space-y-1.5">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-text-secondary">
                  <Compass
                    className="h-3.5 w-3.5 text-primary"
                    aria-hidden="true"
                  />
                  Recent Geofence Transitions (
                  {realtime.geofenceTransitions.length})
                </p>
                {realtime.geofenceTransitions.slice(0, 3).map((evt) => (
                  <div
                    key={evt.eventId}
                    className="gs-surface-soft rounded-lg px-2.5 py-1.5 text-[11px]"
                  >
                    <p className="font-medium text-foreground">
                      {evt.zoneName} · {evt.transition}
                    </p>
                    <p className="text-text-secondary gs-tabular">
                      {evt.entityType} {evt.entityId.slice(0, 6)} ·{" "}
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
