"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Compass,
  Layers,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useOperations } from "@/hooks/use-operations";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

type SnapshotIncident = {
  id: string;
  title: string;
  village?: string | null;
  district?: string | null;
  latitude: number;
  longitude: number;
  riskLevel: string;
  status: string;
  elephantCount?: number | null;
};

type SnapshotResponder = {
  id: string;
  designation?: string | null;
  division?: string | null;
  status: string;
  currentLatitude?: number | null;
  currentLongitude?: number | null;
  lastLocationAt?: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
  };
  assignments?: Array<{
    id: string;
    incidentId: string;
    status: string;
  }>;
};

type SnapshotGeofence = {
  id: string;
  name: string;
  zoneType?: string;
  centerLatitude?: number;
  centerLongitude?: number;
  radiusMeters?: number;
};

type LayerFilter = "all" | "incidents" | "responders" | "obstructions";

const ODISHA_BOUNDS = {
  minLat: 19.0,
  maxLat: 22.6,
  minLng: 82.0,
  maxLng: 87.6,
};

function projectToPercent(lat: number, lng: number) {
  const x =
    ((lng - ODISHA_BOUNDS.minLng) /
      (ODISHA_BOUNDS.maxLng - ODISHA_BOUNDS.minLng)) *
    100;
  const y =
    ((ODISHA_BOUNDS.maxLat - lat) /
      (ODISHA_BOUNDS.maxLat - ODISHA_BOUNDS.minLat)) *
    100;

  return {
    leftPercent: Math.min(94, Math.max(6, x)),
    topPercent: Math.min(92, Math.max(8, y)),
  };
}

export function OfficerLiveMapView() {
  const { incidents: opsIncidents } = useOperations();
  const realtime = useRealtime();

  const [snapshotIncidents, setSnapshotIncidents] = useState<SnapshotIncident[]>([]);
  const [snapshotResponders, setSnapshotResponders] = useState<SnapshotResponder[]>([]);
  const [geofences, setGeofences] = useState<SnapshotGeofence[]>([]);
  const [realtimeGeoConnected, setRealtimeGeoConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [layer, setLayer] = useState<LayerFilter>("all");
  const [selectedPin, setSelectedPin] = useState<{
    kind: "incident" | "responder";
    id: string;
  } | null>(null);

  const fetchSnapshotData = useCallback(async () => {
    const res = await fetch(API_ENDPOINTS.geo.snapshot, {
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      realtimeConnected?: boolean;
      incidents?: SnapshotIncident[];
      responders?: SnapshotResponder[];
      geofences?: SnapshotGeofence[];
    };
  }, []);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSnapshotData();
      if (!data) return;
      setRealtimeGeoConnected(Boolean(data.realtimeConnected));
      setSnapshotIncidents(data.incidents ?? []);
      setSnapshotResponders(data.responders ?? []);
      setGeofences(data.geofences ?? []);
    } finally {
      setLoading(false);
    }
  }, [fetchSnapshotData]);

  useEffect(() => {
    let active = true;
    void fetchSnapshotData().then((data) => {
      if (!active) return;
      if (data) {
        setRealtimeGeoConnected(Boolean(data.realtimeConnected));
        setSnapshotIncidents(data.incidents ?? []);
        setSnapshotResponders(data.responders ?? []);
        setGeofences(data.geofences ?? []);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchSnapshotData, opsIncidents.length]);

  const mergedResponders = useMemo(() => {
    return snapshotResponders.map((resp) => {
      const liveLoc = realtime.responderLocations[resp.id];
      const liveStatus = realtime.responderStatuses[resp.id];
      const latitude = liveLoc?.latitude ?? resp.currentLatitude ?? null;
      const longitude = liveLoc?.longitude ?? resp.currentLongitude ?? null;
      return {
        ...resp,
        latitude,
        longitude,
        accuracyMeters: liveLoc?.accuracyMeters,
        recordedAt: liveLoc?.recordedAt ?? resp.lastLocationAt ?? null,
        isLiveSocket: Boolean(liveLoc),
        isStale: liveLoc?.isStale ?? false,
        liveOperationalStatus: liveStatus?.status ?? resp.status,
      };
    });
  }, [
    snapshotResponders,
    realtime.responderLocations,
    realtime.responderStatuses,
  ]);

  const selectedIncident =
    selectedPin?.kind === "incident"
      ? snapshotIncidents.find((i) => i.id === selectedPin.id) ?? null
      : null;

  const selectedResponder =
    selectedPin?.kind === "responder"
      ? mergedResponders.find((r) => r.id === selectedPin.id) ?? null
      : null;

  const showIncidents = layer === "all" || layer === "incidents";
  const showResponders = layer === "all" || layer === "responders";
  const showObstructions = layer === "all" || layer === "obstructions";

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            PostGIS Spatial Operations · Live Coordinate Grid
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Live Operations Map
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Monitor active incident coordinates, live Socket.IO + Redis responder
            GPS markers, geofence alert zones, and reported route obstructions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            tone={realtime.socketState === "connected" ? "success" : "warning"}
            showDot
          >
            Socket.IO: {realtime.socketState}
          </StatusBadge>
          <StatusBadge tone={realtimeGeoConnected ? "success" : "neutral"}>
            PostGIS Snapshot: {realtimeGeoConnected ? "Connected" : "DB Fallback"}
          </StatusBadge>
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground hover:bg-surface-secondary"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Sync Map
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SurfaceCard
          elevation="raised"
          padding="md"
          className="space-y-4 xl:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="text-[14px] font-semibold text-foreground">
                Odisha Corridor Telemetry Projection
              </span>
            </div>

            <div className="inline-flex rounded-lg border border-border bg-surface-secondary p-1 gap-1">
              {(
                [
                  { id: "all", label: "All Layers" },
                  { id: "incidents", label: `Incidents (${snapshotIncidents.length})` },
                  { id: "responders", label: `Responders (${mergedResponders.length})` },
                  { id: "obstructions", label: `Obstructions (${realtime.routeObstructions.length})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayer(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-[12px] font-medium ${
                    layer === opt.id
                      ? "bg-surface text-foreground shadow-sm"
                      : "text-text-secondary hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative h-[430px] w-full overflow-hidden rounded-xl border border-border bg-gradient-to-br from-[#F3F6F1] via-[#E9EFE5] to-[#E3EAD9]">
            {/* Latitude/Longitude tactical grid */}
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-40"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(64,85,56,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(64,85,56,0.16) 1px, transparent 1px)",
                backgroundSize: "12.5% 12.5%",
              }}
            />

            <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-md bg-surface/90 px-2.5 py-1 text-[11px] font-medium text-text-secondary border border-border">
              <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>WGS84 Odisha Sector (19.0°–22.6°N, 82.0°–87.6°E)</span>
            </div>

            {/* Geofence rings when PostGIS returns zones */}
            {geofences.map((zone) => {
              if (
                typeof zone.centerLatitude !== "number" ||
                typeof zone.centerLongitude !== "number"
              ) {
                return null;
              }
              const pos = projectToPercent(
                zone.centerLatitude,
                zone.centerLongitude,
              );
              return (
                <div
                  key={zone.id}
                  title={`Geofence: ${zone.name}`}
                  style={{
                    top: `${pos.topPercent}%`,
                    left: `${pos.leftPercent}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                >
                  <div className="h-14 w-14 rounded-full border-2 border-dashed border-warning/60 bg-warning/10" />
                </div>
              );
            })}

            {/* Incidents */}
            {showIncidents &&
              snapshotIncidents.map((inc) => {
                const pos = projectToPercent(inc.latitude, inc.longitude);
                const selected =
                  selectedPin?.kind === "incident" && selectedPin.id === inc.id;
                const badgeClass =
                  inc.riskLevel === "CRITICAL"
                    ? "bg-danger text-white border-[#8E2A2A]"
                    : inc.riskLevel === "HIGH"
                      ? "bg-warning text-white border-[#8A5A12]"
                      : "bg-info text-white border-[#2E4D73]";
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() =>
                      setSelectedPin({ kind: "incident", id: inc.id })
                    }
                    style={{
                      top: `${pos.topPercent}%`,
                      left: `${pos.leftPercent}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold shadow-sm transition ${badgeClass} ${
                      selected ? "ring-2 ring-foreground scale-105 z-20" : "z-10"
                    }`}
                  >
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    <span className="max-w-[110px] truncate">{inc.village ?? inc.title}</span>
                  </button>
                );
              })}

            {/* Live Responders */}
            {showResponders &&
              mergedResponders.map((resp, idx) => {
                const lat = resp.latitude ?? 20.9517 + idx * 0.18;
                const lng = resp.longitude ?? 85.0985 + idx * 0.22;
                const pos = projectToPercent(lat, lng);
                const selected =
                  selectedPin?.kind === "responder" && selectedPin.id === resp.id;
                return (
                  <button
                    key={resp.id}
                    type="button"
                    onClick={() =>
                      setSelectedPin({ kind: "responder", id: resp.id })
                    }
                    style={{
                      top: `${pos.topPercent}%`,
                      left: `${pos.leftPercent}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold shadow-sm transition ${
                      resp.isLiveSocket
                        ? "bg-success text-white border-[#1B5738]"
                        : "bg-surface text-foreground border-border"
                    } ${selected ? "ring-2 ring-primary scale-105 z-20" : "z-10"}`}
                  >
                    <Navigation className="h-3 w-3" aria-hidden="true" />
                    <span>{resp.user?.name ?? resp.designation ?? "Patrol"}</span>
                  </button>
                );
              })}

            {/* Obstructions */}
            {showObstructions &&
              realtime.routeObstructions.map((ob) => {
                const pos = projectToPercent(ob.latitude, ob.longitude);
                return (
                  <div
                    key={ob.eventId}
                    title={ob.description}
                    style={{
                      top: `${pos.topPercent}%`,
                      left: `${pos.leftPercent}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-md border border-warning bg-warning/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow z-20"
                  >
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    <span>{ob.severity}</span>
                  </div>
                );
              })}

            {loading ? (
              <div className="absolute bottom-3 right-3 rounded-md bg-surface/90 px-2.5 py-1 text-[11px] text-text-secondary border border-border">
                Refreshing coordinates...
              </div>
            ) : null}
          </div>
        </SurfaceCard>

        <div className="space-y-4">
          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <h2 className="text-[14px] font-semibold text-foreground">
              Map Feature Inspector
            </h2>

            {selectedIncident ? (
              <div className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {selectedIncident.title}
                  </span>
                  <StatusBadge tone="warning">
                    {selectedIncident.riskLevel}
                  </StatusBadge>
                </div>
                <p className="text-text-secondary">
                  Location: {selectedIncident.village ?? "N/A"},{" "}
                  {selectedIncident.district ?? "Odisha"}
                </p>
                <p className="text-text-secondary">
                  Coordinates: {selectedIncident.latitude.toFixed(5)},{" "}
                  {selectedIncident.longitude.toFixed(5)}
                </p>
                <p className="text-text-secondary">
                  Status: {selectedIncident.status}
                </p>
                <Link
                  href={`/officer/incidents/${selectedIncident.id}`}
                  className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-[12px] font-medium text-white hover:bg-primary-hover"
                >
                  Open Incident Workspace
                </Link>
              </div>
            ) : selectedResponder ? (
              <div className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {selectedResponder.user?.name ??
                      selectedResponder.designation ??
                      "Responder"}
                  </span>
                  <StatusBadge
                    tone={selectedResponder.isLiveSocket ? "success" : "neutral"}
                  >
                    {selectedResponder.isLiveSocket ? "Live Socket GPS" : "DB Snapshot"}
                  </StatusBadge>
                </div>
                <p className="text-text-secondary">
                  Division: {selectedResponder.division ?? "Odisha Forest Division"}
                </p>
                <p className="text-text-secondary">
                  Status: {selectedResponder.liveOperationalStatus}
                </p>
                <p className="text-text-secondary">
                  Coords:{" "}
                  {selectedResponder.latitude !== null &&
                  selectedResponder.longitude !== null
                    ? `${selectedResponder.latitude.toFixed(5)}, ${selectedResponder.longitude.toFixed(5)}`
                    : "No GPS fix recorded yet"}
                </p>
                {selectedResponder.recordedAt ? (
                  <p className="text-[12px] text-text-muted">
                    Updated:{" "}
                    {new Date(selectedResponder.recordedAt).toLocaleTimeString()}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-[13px] text-text-secondary">
                Select any incident pin or responder marker on the map to inspect
                coordinates and live status.
              </p>
            )}
          </SurfaceCard>

          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-foreground">
                Live Geofence &amp; Route Events
              </h2>
            </div>

            {realtime.geofenceTransitions.length === 0 &&
            realtime.routeObstructions.length === 0 ? (
              <p className="text-[12px] text-text-secondary">
                No geofence crossings or road obstructions pushed during this
                session yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto text-[12px]">
                {realtime.routeObstructions.map((ob) => (
                  <div
                    key={ob.eventId}
                    className="rounded-lg border border-warning/40 bg-warning/10 p-2.5"
                  >
                    <p className="font-semibold text-foreground">
                      Obstruction ({ob.severity})
                    </p>
                    <p className="text-text-secondary">{ob.description}</p>
                  </div>
                ))}
                {realtime.geofenceTransitions.map((gf) => (
                  <div
                    key={gf.eventId}
                    className="rounded-lg border border-border bg-surface-secondary/60 p-2.5"
                  >
                    <p className="font-semibold text-foreground">
                      {gf.entityType} {gf.transition}: {gf.zoneName}
                    </p>
                    <p className="text-text-muted">
                      {new Date(gf.timestamp).toLocaleTimeString()}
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
