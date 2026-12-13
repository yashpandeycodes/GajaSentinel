"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Compass,
  Layers,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trees,
} from "lucide-react";
import { OdishaLeafletMap } from "@/components/map/odisha-leaflet-map";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { DEMO_INCIDENTS, DEMO_RESPONDERS } from "@/data/mock/operations-data";
import { useAuth } from "@/hooks/use-auth";
import { useShell } from "@/hooks/use-shell";
import {
  AREA_KIND_LABELS,
  buildOperationalAreaDirectory,
  DEFAULT_AREA_FILTERS,
  filterOperationalAreas,
  type AdminDirectoryUserRef,
  type AreaFilterState,
  type OperationalAreaKind,
} from "@/lib/admin/operational-areas-utils";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import {
  buildMergedMapIncidents,
  buildMergedMapResponders,
  isValidCoordinate,
  type GeoCoordinate,
  type GeoSnapshotPayload,
  type SelectedMapEntity,
} from "@/lib/geo/live-map-utils";
import { useRealtime } from "@/providers/realtime-provider";

const AREA_TYPE_OPTIONS: readonly ("ALL" | OperationalAreaKind)[] = [
  "ALL",
  "DIVISION",
  "GEOFENCE",
  "VILLAGE",
  "RESPONDER_SECTOR",
];

export function AdminAreasView() {
  const { session } = useAuth();
  const realtime = useRealtime();
  const { state: shellState, setSearchQuery } = useShell();
  const isDemo = Boolean(session?.isDemo);

  const [snapshot, setSnapshot] = useState<GeoSnapshotPayload | null>(null);
  const [adminUsers, setAdminUsers] = useState<readonly AdminDirectoryUserRef[]>(
    [],
  );
  const [loading, setLoading] = useState(!isDemo);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [filters, setFilters] = useState<AreaFilterState>(DEFAULT_AREA_FILTERS);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [selectedEntity, setSelectedEntity] =
    useState<SelectedMapEntity>(null);
  const [zoom, setZoom] = useState(1);
  const [resetTarget, setResetTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
  } | null>(null);

  const [adminDivisions, setAdminDivisions] = useState<
    Array<{ id: string; name: string; district: string }>
  >([]);
  const [adminGeofences, setAdminGeofences] = useState<
    Array<{
      id: string;
      name: string;
      divisionId: string;
      zoneType: string;
      radiusMeters: number | null;
      isActive: boolean;
    }>
  >([]);
  const [adminVillages, setAdminVillages] = useState<
    Array<{
      id: string;
      name: string;
      divisionId: string;
      population: number;
      latitude: number;
      longitude: number;
    }>
  >([]);
  const [govMode, setGovMode] = useState<
    "geofence" | "polygon" | "division" | "village"
  >("geofence");
  const [divName, setDivName] = useState("");
  const [divDistrict, setDivDistrict] = useState("Mayurbhanj");
  const [gfName, setGfName] = useState("");
  const [gfDivision, setGfDivision] = useState("Odisha Forest Division");
  const [gfZoneType, setGfZoneType] = useState<
    | "village_buffer"
    | "elephant_corridor"
    | "incident_perimeter"
    | "restricted_forest"
    | "alert_zone"
  >("alert_zone");
  const [gfLat, setGfLat] = useState("20.8400");
  const [gfLng, setGfLng] = useState("85.1100");
  const [gfRadius, setGfRadius] = useState("5000");
  const [polyCoordsText, setPolyCoordsText] = useState(
    "21.8200,86.1000\n21.8400,86.1400\n21.8000,86.1500\n21.7900,86.1100",
  );
  const [villageName, setVillageName] = useState("");
  const [villageDivision, setVillageDivision] = useState("Odisha Forest Division");
  const [villagePopulation, setVillagePopulation] = useState("1200");
  const [villageLat, setVillageLat] = useState("21.7600");
  const [villageLng, setVillageLng] = useState("86.1200");
  const [savingArea, setSavingArea] = useState(false);
  const [areaFeedback, setAreaFeedback] = useState<string | null>(null);

  const effectiveSnapshot = isDemo ? null : snapshot;
  const effectiveUsers = useMemo(
    () => (isDemo ? [] : adminUsers),
    [isDemo, adminUsers],
  );
  const effectiveError = isDemo ? null : errorMessage;

  const triggerReload = () => {
    if (isDemo) return;
    setLoading(true);
    setReloadTick((prev) => prev + 1);
  };

  useEffect(() => {
    if (isDemo) return;
    const controller = new AbortController();
    let active = true;

    Promise.all([
      fetch(API_ENDPOINTS.geo.snapshot, {
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      }).then(async (res) => ({
        ok: res.ok,
        status: res.status,
        data: (await res.json().catch(() => null)) as GeoSnapshotPayload | null,
      })),
      fetch(API_ENDPOINTS.admin.users, {
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      }).then(async (res) => ({
        ok: res.ok,
        status: res.status,
        data: (await res.json().catch(() => null)) as {
          users?: AdminDirectoryUserRef[];
          message?: string;
        } | null,
      })),
      fetch(API_ENDPOINTS.admin.areas, {
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      }).then(async (res) => ({
        ok: res.ok,
        status: res.status,
        data: (await res.json().catch(() => null)) as {
          divisions?: Array<{ id: string; name: string; district: string }>;
          geofences?: Array<{
            id: string;
            name: string;
            divisionId: string;
            zoneType: string;
            radiusMeters: number | null;
            isActive: boolean;
          }>;
          villages?: Array<{
            id: string;
            name: string;
            divisionId: string;
            population: number;
            latitude: number;
            longitude: number;
          }>;
        } | null,
      })),
    ])
      .then(([snapRes, usersRes, areasRes]) => {
        if (!active) return;
        if (areasRes.ok && areasRes.data) {
          setAdminDivisions(areasRes.data.divisions ?? []);
          setAdminGeofences(areasRes.data.geofences ?? []);
          setAdminVillages(areasRes.data.villages ?? []);
        }

        if (snapRes.ok && snapRes.data?.success) {
          setSnapshot(snapRes.data);
        } else {
          setSnapshot(null);
        }

        if (usersRes.ok && usersRes.data?.users) {
          setAdminUsers(usersRes.data.users);
        } else {
          setAdminUsers([]);
        }

        if (!snapRes.ok && !usersRes.ok) {
          setErrorMessage(
            snapRes.data?.message ??
              usersRes.data?.message ??
              `Geospatial & admin endpoints returned HTTP ${snapRes.status}/${usersRes.status}.`,
          );
        } else if (!snapRes.ok) {
          setErrorMessage(
            snapRes.data?.message ??
              `Geospatial snapshot unavailable (HTTP ${snapRes.status}).`,
          );
        } else {
          setErrorMessage(null);
        }
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Unable to load administrative area endpoints.",
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [isDemo, reloadTick]);

  const directory = useMemo(
    () =>
      buildOperationalAreaDirectory({
        snapshot: effectiveSnapshot,
        adminUsers: effectiveUsers,
        demoResponders: DEMO_RESPONDERS,
        demoIncidents: DEMO_INCIDENTS,
        isDemoData: isDemo,
      }),
    [effectiveSnapshot, effectiveUsers, isDemo],
  );

  const divisionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of directory) {
      set.add(item.division);
    }
    return [...set].sort();
  }, [directory]);

  const effectiveQuery = filters.query || shellState.searchQuery;
  const effectiveFilters = useMemo(
    () => ({ ...filters, query: effectiveQuery }),
    [filters, effectiveQuery],
  );

  const filteredAreas = useMemo(
    () => filterOperationalAreas(directory, effectiveFilters),
    [directory, effectiveFilters],
  );

  const selectedArea = useMemo(
    () =>
      filteredAreas.find((item) => item.id === selectedAreaId) ??
      directory.find((item) => item.id === selectedAreaId) ??
      null,
    [filteredAreas, directory, selectedAreaId],
  );

  const mapIncidents = useMemo(
    () =>
      buildMergedMapIncidents({
        snapshotIncidents: effectiveSnapshot?.incidents ?? [],
        operationsIncidents: isDemo ? DEMO_INCIDENTS : [],
        isDemoData: isDemo,
      }),
    [effectiveSnapshot?.incidents, isDemo],
  );

  const mapResponders = useMemo(
    () =>
      buildMergedMapResponders({
        snapshotResponders: effectiveSnapshot?.responders ?? [],
        operationsResponders: isDemo ? DEMO_RESPONDERS : [],
        realtimeLocations: realtime.responderLocations,
        realtimeStatuses: realtime.responderStatuses,
        isDemoData: isDemo,
      }),
    [
      effectiveSnapshot?.responders,
      isDemo,
      realtime.responderLocations,
      realtime.responderStatuses,
    ],
  );

  const activeVillages = useMemo(
    () => (isDemo ? [] : (effectiveSnapshot?.villages ?? [])),
    [isDemo, effectiveSnapshot?.villages],
  );
  const activeGeofences = useMemo(
    () => (isDemo ? [] : (effectiveSnapshot?.geofences ?? [])),
    [isDemo, effectiveSnapshot?.geofences],
  );

  const focusCoord = useMemo<GeoCoordinate | null>(() => {
    if (selectedArea?.center) return selectedArea.center;
    if (!selectedEntity) return null;
    if (selectedEntity.kind === "incident") {
      const inc = mapIncidents.find((i) => i.id === selectedEntity.id);
      return inc?.hasValidCoords && inc.latitude !== null && inc.longitude !== null
        ? { latitude: inc.latitude, longitude: inc.longitude }
        : null;
    }
    if (selectedEntity.kind === "village") {
      const v = activeVillages.find((item) => item.id === selectedEntity.id);
      return v?.center ?? null;
    }
    return null;
  }, [selectedArea, selectedEntity, mapIncidents, activeVillages]);

  const totalPlottedCount =
    mapIncidents.filter((i) => i.hasValidCoords).length +
    mapResponders.filter((r) => r.hasValidCoords).length +
    activeVillages.length +
    activeGeofences.length;

  const hasActiveFilters =
    effectiveQuery.trim() !== "" ||
    effectiveFilters.areaType !== "ALL" ||
    effectiveFilters.division !== "ALL";

  const responderSectorCount = directory.filter(
    (d) => d.areaType === "RESPONDER_SECTOR",
  ).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-border pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-primary">
            Super Admin · Geographic Governance &amp; Coverage
          </p>
          <h1 className="mt-1 text-[26px] sm:text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Operational Areas
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary max-w-2xl">
            Manage forest divisions, registered villages, circular &amp; polygon alert zones, and active patrol sectors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemo ? (
            <SampleDataNotice label="Demo Mode · Sample sector preview" />
          ) : effectiveSnapshot?.realtimeConnected ? (
            <StatusBadge tone="success" showDot>
              Spatial Zones Active
            </StatusBadge>
          ) : (
            <StatusBadge tone="neutral" showDot>
              Snapshot Ready
            </StatusBadge>
          )}

          {!isDemo && (
            <button
              type="button"
              onClick={triggerReload}
              disabled={loading}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          )}
        </div>
      </header>

      {/* Unavailable Backend Banner */}
      {effectiveError && (
        <SurfaceCard elevation="soft" padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-start gap-2 text-text-secondary">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 text-warning shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium text-foreground">
                  Partial backend area availability
                </p>
                <p>{effectiveError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={triggerReload}
              className="gs-btn-secondary rounded-lg px-2.5 py-1 text-[12px] font-medium"
            >
              Retry
            </button>
          </div>
        </SurfaceCard>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
          <p className="text-[11px] text-text-muted">Divisions in scope</p>
          <p className="mt-0.5 text-[17px] font-semibold text-foreground gs-tabular">
            {divisionOptions.length}
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
          <p className="text-[11px] text-text-muted">Geofence zones</p>
          <p className="mt-0.5 text-[17px] font-semibold text-foreground gs-tabular">
            {isDemo ? "N/A (Demo)" : activeGeofences.length}
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
          <p className="text-[11px] text-text-muted">Mapped villages</p>
          <p className="mt-0.5 text-[17px] font-semibold text-foreground gs-tabular">
            {isDemo ? "N/A (Demo)" : activeVillages.length}
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
          <p className="text-[11px] text-text-muted">Responder sectors</p>
          <p className="mt-0.5 text-[17px] font-semibold text-foreground gs-tabular">
            {responderSectorCount}
          </p>
        </div>
      </div>

      {/* Main Split: Spatial Coverage Canvas + Selected Area Details */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)]">
        <div className="min-w-0">
          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="text-[14px] font-semibold text-foreground">
                  Odisha Spatial Coverage Map
                </span>
                <span className="font-mono text-[11px] text-text-muted">
                  ({totalPlottedCount} plotted)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {effectiveError && (
                  <button
                    type="button"
                    onClick={triggerReload}
                    className="gs-btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-medium text-warning"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setSelectedEntity(null);
                    setSelectedAreaId(null);
                    setResetTarget({ lat: 20.65, lng: 85.15, zoom: 8 });
                  }}
                  className="gs-btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-medium"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset View</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <OdishaLeafletMap
                heightClass="h-[460px]"
                center={[20.65, 85.15]}
                zoom={8}
                incidents={mapIncidents
                  .filter(
                    (inc) =>
                      inc.hasValidCoords &&
                      inc.latitude !== null &&
                      inc.longitude !== null,
                  )
                  .map((inc) => ({
                    id: inc.id,
                    lat: inc.latitude!,
                    lng: inc.longitude!,
                    label: inc.generalLocation || inc.title,
                    riskLevel:
                      inc.priority === "UNASSESSED" ? "LOW" : inc.priority,
                    selected:
                      selectedEntity?.kind === "incident" &&
                      selectedEntity.id === inc.id,
                    onClick: () => {
                      setSelectedEntity({ kind: "incident", id: inc.id });
                      setZoom((prev) => (prev < 1.25 ? 1.25 : prev));
                    },
                  }))}
                responders={mapResponders
                  .filter(
                    (resp) =>
                      resp.hasValidCoords &&
                      resp.latitude !== null &&
                      resp.longitude !== null,
                  )
                  .map((resp) => ({
                    id: resp.id,
                    lat: resp.latitude!,
                    lng: resp.longitude!,
                    label: resp.name,
                    isLive: resp.telemetrySource === "socket",
                    selected:
                      selectedEntity?.kind === "responder" &&
                      selectedEntity.id === resp.id,
                    onClick: () => {
                      setSelectedEntity({ kind: "responder", id: resp.id });
                      setZoom((prev) => (prev < 1.25 ? 1.25 : prev));
                    },
                  }))}
                geofences={activeGeofences
                  .filter((f) =>
                    isValidCoordinate(f.center?.latitude, f.center?.longitude),
                  )
                  .map((f) => ({
                    id: f.id,
                    lat: f.center!.latitude,
                    lng: f.center!.longitude,
                    name: f.name,
                    radiusMeters: f.radiusMeters,
                  }))}
                focusTarget={
                  focusCoord
                    ? {
                        lat: focusCoord.latitude,
                        lng: focusCoord.longitude,
                        zoom: zoom > 1 ? 11 : 9,
                      }
                    : resetTarget
                }
              />

              <div className="gs-floating pointer-events-none absolute left-14 top-3 z-[400] hidden sm:flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-text-secondary">
                <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>WGS84 Odisha Governance (OpenStreetMap)</span>
              </div>

              {loading && (
                <div className="gs-floating pointer-events-none absolute bottom-3 right-3 z-[400] rounded-md px-2.5 py-1 text-[11px] text-text-secondary">
                  Refreshing spatial snapshot...
                </div>
              )}
            </div>
          </SurfaceCard>
        </div>

        {/* Selected Area Inspector + Read-Only Governance Note */}
        <div className="min-w-0 space-y-4">
          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <div className="flex items-center gap-2">
              <Trees className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-foreground">
                Operational Area Details
              </h2>
            </div>

            {selectedArea ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="olive">
                    {AREA_KIND_LABELS[selectedArea.areaType]}
                  </StatusBadge>
                  <StatusBadge tone="neutral">
                    {selectedArea.statusLabel}
                  </StatusBadge>
                </div>

                <div>
                  <h3 className="text-[16px] font-semibold text-foreground">
                    {selectedArea.name}
                  </h3>
                  <p className="text-[12px] text-text-secondary">
                    Division: {selectedArea.division} ·{" "}
                    {selectedArea.sectorLabel}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
                  <div className="gs-surface-soft rounded-xl px-3 py-2">
                    <p className="text-[11px] text-text-muted">Coordinates</p>
                    <p className="mt-0.5 font-mono text-foreground gs-tabular">
                      {selectedArea.center
                        ? `${selectedArea.center.latitude.toFixed(4)}° N, ${selectedArea.center.longitude.toFixed(4)}° E`
                        : "Division-wide scope"}
                    </p>
                  </div>
                  <div className="gs-surface-soft rounded-xl px-3 py-2">
                    <p className="text-[11px] text-text-muted">
                      Boundary / metrics
                    </p>
                    <p className="mt-0.5 text-foreground gs-tabular">
                      {typeof selectedArea.radiusMeters === "number"
                        ? `${selectedArea.radiusMeters}m buffer`
                        : typeof selectedArea.population === "number"
                          ? `Pop. ${selectedArea.population.toLocaleString()}`
                          : selectedArea.incidentCount !== null
                            ? `${selectedArea.incidentCount} active incidents`
                            : "Authoritative spatial record"}
                    </p>
                  </div>
                </div>

                {selectedArea.assignedUnits.length > 0 && (
                  <div className="gs-surface-soft rounded-xl px-3 py-2 text-[12px]">
                    <p className="text-[11px] font-medium text-text-secondary">
                      Assigned responder units (
                      {selectedArea.assignedUnits.length})
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {selectedArea.assignedUnits.map((unit) => (
                        <span
                          key={unit}
                          className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] text-foreground"
                        >
                          {unit}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selectedArea.center && (
                    <button
                      type="button"
                      onClick={() =>
                        setZoom((prev) => (prev < 1.45 ? 1.45 : prev))
                      }
                      className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
                    >
                      <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                      Focus on map
                    </button>
                  )}
                  <Link
                    href="/admin/users"
                    className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
                  >
                    User Directory
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ) : (
              <p className="text-[13px] text-text-secondary leading-relaxed">
                Select any division, geofence, mapped village, or responder
                sector in the directory below to inspect coordinates, coverage
                metadata, and assigned units.
              </p>
            )}
          </SurfaceCard>

          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="text-[14px] font-semibold text-foreground">
                  Manage Divisions, Villages &amp; Alert Zones
                </h2>
              </div>
              <div className="gs-surface-recessed inline-flex flex-wrap rounded-lg p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setGovMode("geofence")}
                  className={`rounded-md px-2 py-1 font-medium ${
                    govMode === "geofence"
                      ? "bg-surface text-foreground shadow-sm"
                      : "text-text-secondary"
                  }`}
                >
                  Circle Zone
                </button>
                <button
                  type="button"
                  onClick={() => setGovMode("polygon")}
                  className={`rounded-md px-2 py-1 font-medium ${
                    govMode === "polygon"
                      ? "bg-surface text-foreground shadow-sm"
                      : "text-text-secondary"
                  }`}
                >
                  Polygon Zone
                </button>
                <button
                  type="button"
                  onClick={() => setGovMode("village")}
                  className={`rounded-md px-2 py-1 font-medium ${
                    govMode === "village"
                      ? "bg-surface text-foreground shadow-sm"
                      : "text-text-secondary"
                  }`}
                >
                  Village
                </button>
                <button
                  type="button"
                  onClick={() => setGovMode("division")}
                  className={`rounded-md px-2 py-1 font-medium ${
                    govMode === "division"
                      ? "bg-surface text-foreground shadow-sm"
                      : "text-text-secondary"
                  }`}
                >
                  Division
                </button>
              </div>
            </div>

            {govMode === "division" ? (
              <form
                onSubmit={async (event: FormEvent) => {
                  event.preventDefault();
                  if (isDemo) return;
                  setSavingArea(true);
                  setAreaFeedback(null);
                  try {
                    const res = await fetch(API_ENDPOINTS.admin.areas, {
                      method: "POST",
                      credentials: "include",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        kind: "division",
                        name: divName,
                        district: divDistrict,
                      }),
                    });
                    const data = (await res.json().catch(() => null)) as {
                      success?: boolean;
                      message?: string;
                    } | null;
                    setAreaFeedback(data?.message ?? "Division request finished.");
                    if (res.ok && data?.success) {
                      setDivName("");
                      triggerReload();
                    }
                  } finally {
                    setSavingArea(false);
                  }
                }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Division name (e.g. Similipal North)"
                    value={divName}
                    onChange={(e) => setDivName(e.target.value)}
                    className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] text-foreground"
                  />
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="District (e.g. Mayurbhanj)"
                    value={divDistrict}
                    onChange={(e) => setDivDistrict(e.target.value)}
                    className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] text-foreground"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingArea || isDemo}
                  className="gs-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:opacity-60"
                >
                  {savingArea ? "Saving..." : "Save Forest Division"}
                </button>
              </form>
            ) : govMode === "village" ? (
              <form
                onSubmit={async (event: FormEvent) => {
                  event.preventDefault();
                  if (isDemo) return;
                  setSavingArea(true);
                  setAreaFeedback(null);
                  try {
                    const res = await fetch(API_ENDPOINTS.admin.areas, {
                      method: "POST",
                      credentials: "include",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        kind: "village",
                        name: villageName,
                        divisionId: villageDivision,
                        population: Number(villagePopulation) || 500,
                        latitude: Number(villageLat),
                        longitude: Number(villageLng),
                      }),
                    });
                    const data = (await res.json().catch(() => null)) as {
                      success?: boolean;
                      message?: string;
                    } | null;
                    setAreaFeedback(data?.message ?? "Village saved.");
                    if (res.ok && data?.success) {
                      setVillageName("");
                      triggerReload();
                    }
                  } finally {
                    setSavingArea(false);
                  }
                }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Settlement / village name"
                    value={villageName}
                    onChange={(e) => setVillageName(e.target.value)}
                    className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] text-foreground"
                  />
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Forest division"
                    value={villageDivision}
                    onChange={(e) => setVillageDivision(e.target.value)}
                    className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] text-foreground"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder="Population"
                    value={villagePopulation}
                    onChange={(e) => setVillagePopulation(e.target.value)}
                    className="gs-surface-recessed h-8 rounded-xl px-2.5 text-[12px] text-foreground"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    required
                    placeholder="Lat"
                    value={villageLat}
                    onChange={(e) => setVillageLat(e.target.value)}
                    className="gs-surface-recessed h-8 rounded-xl px-2.5 text-[12px] text-foreground"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    required
                    placeholder="Lng"
                    value={villageLng}
                    onChange={(e) => setVillageLng(e.target.value)}
                    className="gs-surface-recessed h-8 rounded-xl px-2.5 text-[12px] text-foreground"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingArea || isDemo}
                  className="gs-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:opacity-60"
                >
                  {savingArea ? "Saving..." : "Save Settlement / Village"}
                </button>
              </form>
            ) : govMode === "polygon" ? (
              <form
                onSubmit={async (event: FormEvent) => {
                  event.preventDefault();
                  if (isDemo) return;
                  const ring = polyCoordsText
                    .split(/\r?\n/)
                    .map((line) => line.split(",").map((v) => Number(v.trim())))
                    .filter(
                      (pair): pair is [number, number] =>
                        pair.length === 2 &&
                        Number.isFinite(pair[0]) &&
                        Number.isFinite(pair[1]),
                    );
                  if (ring.length < 3) {
                    setAreaFeedback("Enter at least 3 lat,lng vertices (one per line).");
                    return;
                  }
                  setSavingArea(true);
                  setAreaFeedback(null);
                  try {
                    const res = await fetch(API_ENDPOINTS.admin.areas, {
                      method: "POST",
                      credentials: "include",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        kind: "polygon_geofence",
                        name: gfName || "Corridor Polygon",
                        divisionId: gfDivision,
                        zoneType: gfZoneType,
                        polygonRing: ring,
                      }),
                    });
                    const data = (await res.json().catch(() => null)) as {
                      success?: boolean;
                      message?: string;
                    } | null;
                    setAreaFeedback(data?.message ?? "Polygon geofence created.");
                    if (res.ok && data?.success) {
                      setGfName("");
                      triggerReload();
                    }
                  } finally {
                    setSavingArea(false);
                  }
                }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Polygon corridor / boundary name"
                    value={gfName}
                    onChange={(e) => setGfName(e.target.value)}
                    className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] text-foreground"
                  />
                  <select
                    value={gfZoneType}
                    onChange={(e) =>
                      setGfZoneType(e.target.value as typeof gfZoneType)
                    }
                    className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
                  >
                    <option value="elephant_corridor">Elephant Corridor</option>
                    <option value="restricted_forest">Restricted Forest</option>
                    <option value="village_buffer">Village Buffer</option>
                    <option value="alert_zone">Alert Zone</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={polyCoordsText}
                  onChange={(e) => setPolyCoordsText(e.target.value)}
                  placeholder="lat,lng vertices (one per line)"
                  className="gs-surface-recessed w-full rounded-xl p-2 font-mono text-[11px] text-foreground"
                />
                <button
                  type="submit"
                  disabled={savingArea || isDemo}
                  className="gs-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:opacity-60"
                >
                  {savingArea ? "Creating..." : "Create Polygon Boundary"}
                </button>
              </form>
            ) : (
              <form
                onSubmit={async (event: FormEvent) => {
                  event.preventDefault();
                  if (isDemo) return;
                  setSavingArea(true);
                  setAreaFeedback(null);
                  try {
                    const res = await fetch(API_ENDPOINTS.admin.areas, {
                      method: "POST",
                      credentials: "include",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        kind: "geofence",
                        name: gfName,
                        divisionId: gfDivision,
                        zoneType: gfZoneType,
                        latitude: Number(gfLat),
                        longitude: Number(gfLng),
                        radiusMeters: Number(gfRadius),
                      }),
                    });
                    const data = (await res.json().catch(() => null)) as {
                      success?: boolean;
                      message?: string;
                    } | null;
                    setAreaFeedback(data?.message ?? "Geofence request finished.");
                    if (res.ok && data?.success) {
                      setGfName("");
                      triggerReload();
                    }
                  } finally {
                    setSavingArea(false);
                  }
                }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Zone name (e.g. Salbari Corridor)"
                    value={gfName}
                    onChange={(e) => setGfName(e.target.value)}
                    className="gs-surface-recessed h-9 rounded-xl px-3 text-[12px] text-foreground"
                  />
                  <select
                    value={gfZoneType}
                    onChange={(e) =>
                      setGfZoneType(e.target.value as typeof gfZoneType)
                    }
                    className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
                  >
                    <option value="alert_zone">Alert Zone</option>
                    <option value="village_buffer">Village Buffer</option>
                    <option value="elephant_corridor">Elephant Corridor</option>
                    <option value="restricted_forest">Restricted Forest</option>
                    <option value="incident_perimeter">Incident Perimeter</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <input
                    type="text"
                    required
                    value={gfDivision}
                    onChange={(e) => setGfDivision(e.target.value)}
                    placeholder="Division"
                    className="gs-surface-recessed col-span-2 h-8 rounded-xl px-2.5 text-[12px] text-foreground sm:col-span-1"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={gfLat}
                    onChange={(e) => setGfLat(e.target.value)}
                    placeholder="Lat"
                    className="gs-surface-recessed h-8 rounded-xl px-2.5 text-[12px] text-foreground"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={gfLng}
                    onChange={(e) => setGfLng(e.target.value)}
                    placeholder="Lng"
                    className="gs-surface-recessed h-8 rounded-xl px-2.5 text-[12px] text-foreground"
                  />
                  <input
                    type="number"
                    min={100}
                    max={100000}
                    required
                    value={gfRadius}
                    onChange={(e) => setGfRadius(e.target.value)}
                    placeholder="Radius (m)"
                    className="gs-surface-recessed h-8 rounded-xl px-2.5 text-[12px] text-foreground"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingArea || isDemo}
                  className="gs-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:opacity-60"
                >
                  {savingArea ? "Creating..." : "Create Alert Zone"}
                </button>
              </form>
            )}

            {areaFeedback ? (
              <p className="text-[12px] text-primary">{areaFeedback}</p>
            ) : null}

            {adminDivisions.length > 0 || adminGeofences.length > 0 || adminVillages.length > 0 ? (
              <div className="space-y-2 border-t border-border pt-2 text-[11px]">
                <p className="font-medium text-text-secondary">
                  Divisions ({adminDivisions.length}) · Geofences (
                  {adminGeofences.length}) · Villages ({adminVillages.length})
                </p>
                {adminDivisions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {adminDivisions.map((d) => (
                      <span
                        key={d.id}
                        className="rounded-md bg-surface-secondary/70 px-2 py-0.5 text-[10px] font-medium text-foreground"
                      >
                        {d.name} ({d.district})
                      </span>
                    ))}
                  </div>
                )}
                <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                  {adminGeofences.slice(0, 6).map((gf) => (
                    <div
                      key={gf.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface-secondary/50 px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium text-foreground">
                        {gf.name} ({gf.radiusMeters ? `${gf.radiusMeters}m` : "Polygon"})
                      </span>
                      <button
                        type="button"
                        disabled={isDemo}
                        onClick={async () => {
                          await fetch(API_ENDPOINTS.admin.areas, {
                            method: "PATCH",
                            credentials: "include",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({
                              kind: "geofence_status",
                              geofenceId: gf.id,
                              isActive: !gf.isActive,
                            }),
                          });
                          triggerReload();
                        }}
                        className="gs-btn-secondary shrink-0 rounded-md px-2 py-0.5 text-[10px] font-medium"
                      >
                        {gf.isActive ? "Active · Pause" : "Paused · Enable"}
                      </button>
                    </div>
                  ))}
                  {adminVillages.slice(0, 6).map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface-secondary/50 px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium text-foreground">
                        Village: {v.name} (pop {v.population})
                      </span>
                      <button
                        type="button"
                        disabled={isDemo}
                        onClick={async () => {
                          await fetch(
                            `${API_ENDPOINTS.admin.areas}?kind=village&villageId=${encodeURIComponent(v.id)}`,
                            {
                              method: "DELETE",
                              credentials: "include",
                            },
                          );
                          triggerReload();
                        }}
                        className="gs-btn-secondary shrink-0 rounded-md px-2 py-0.5 text-[10px] font-medium text-danger"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </SurfaceCard>
        </div>
      </div>

      {/* Area Directory Search & Filter Controls */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Operational Area Directory ({filteredAreas.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={effectiveQuery}
                onChange={(e) => {
                  const nextValue = e.target.value;
                  if (
                    shellState.searchQuery &&
                    nextValue !== shellState.searchQuery
                  ) {
                    setSearchQuery("");
                  }
                  setFilters((prev) => ({ ...prev, query: nextValue }));
                }}
                placeholder="Search area, division, unit..."
                aria-label="Search operational areas"
                className="gs-surface-recessed h-9 w-full rounded-xl pl-8 pr-3 text-[12px] text-foreground placeholder:text-text-muted"
              />
            </div>

            <select
              aria-label="Filter by area type"
              value={filters.areaType}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  areaType: e.target.value as "ALL" | OperationalAreaKind,
                }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              {AREA_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "ALL" ? "All area types" : AREA_KIND_LABELS[opt]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by division"
              value={filters.division}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, division: e.target.value }))
              }
              className="gs-surface-recessed h-9 rounded-xl px-2.5 text-[12px] text-foreground"
            >
              <option value="ALL">All divisions</option>
              {divisionOptions.map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setFilters(DEFAULT_AREA_FILTERS);
                  if (shellState.searchQuery) setSearchQuery("");
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium text-primary hover:bg-primary-soft"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Clear filters
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <p className="text-[13px] text-text-secondary">
            Loading division and geographic records...
          </p>
        ) : filteredAreas.length === 0 ? (
          <div className="gs-surface-soft rounded-xl p-4 text-center text-[13px] text-text-secondary">
            {hasActiveFilters
              ? "No operational areas match the selected filters."
              : "No geographic division or sector records returned yet."}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[12px] text-text-secondary">
                    <th className="py-2 pr-4 font-medium">Area Name</th>
                    <th className="py-2 pr-4 font-medium">Type</th>
                    <th className="py-2 pr-4 font-medium">Division</th>
                    <th className="py-2 pr-4 font-medium">Sector / Context</th>
                    <th className="py-2 pr-4 font-medium">Assigned Units</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAreas.map((area) => {
                    const isSelected = selectedAreaId === area.id;
                    return (
                      <tr
                        key={area.id}
                        className={`border-b border-border/60 transition-colors ${
                          isSelected
                            ? "bg-primary-soft/45"
                            : "hover:bg-surface-soft"
                        }`}
                      >
                        <td className="py-2.5 pr-4 font-medium text-foreground">
                          {area.name}
                        </td>
                        <td className="py-2.5 pr-4">
                          <StatusBadge tone="olive">
                            {AREA_KIND_LABELS[area.areaType]}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 pr-4 text-text-secondary">
                          {area.division}
                        </td>
                        <td className="py-2.5 pr-4 text-text-secondary">
                          {area.sectorLabel}
                        </td>
                        <td className="py-2.5 pr-4 gs-tabular text-foreground">
                          {area.assignedUnits.length > 0
                            ? `${area.assignedUnits.length} unit${area.assignedUnits.length === 1 ? "" : "s"}`
                            : "—"}
                        </td>
                        <td className="py-2.5 pr-4 text-text-secondary">
                          {area.statusLabel}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAreaId(area.id);
                              setSelectedEntity(area.linkedEntity);
                              if (area.center) setZoom(1.35);
                            }}
                            className="gs-btn-secondary rounded-lg px-2.5 py-1 text-[12px] font-medium"
                          >
                            {isSelected ? "Selected" : "Inspect"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Directory */}
            <div className="space-y-2.5 md:hidden">
              {filteredAreas.map((area) => {
                const isSelected = selectedAreaId === area.id;
                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() => {
                      setSelectedAreaId(area.id);
                      setSelectedEntity(area.linkedEntity);
                      if (area.center) setZoom(1.35);
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? "border-primary bg-primary-soft/45"
                        : "border-border bg-surface hover:bg-surface-soft"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-foreground">
                        <MapPin
                          className="h-3.5 w-3.5 text-primary shrink-0"
                          aria-hidden="true"
                        />
                        {area.name}
                      </span>
                      <StatusBadge tone="olive">
                        {AREA_KIND_LABELS[area.areaType]}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-[12px] text-text-secondary">
                      {area.division} · {area.sectorLabel}
                    </p>
                    <p className="mt-1 text-[11px] text-text-muted gs-tabular">
                      {area.statusLabel} · {area.assignedUnits.length} unit
                      {area.assignedUnits.length === 1 ? "" : "s"}
                    </p>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </SurfaceCard>
    </div>
  );
}
