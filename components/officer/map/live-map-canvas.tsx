"use client";

import {
  AlertCircle,
  AlertTriangle,
  CircleDashed,
  Compass,
  Construction,
  Home,
  Layers,
  LocateFixed,
  Minus,
  OctagonAlert,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import type { LiveRouteObstruction } from "@/hooks/use-realtime-socket";
import {
  isValidCoordinate,
  projectCoordinate,
  type MapHotspotPoint,
  type MapIncidentViewModel,
  type MapLayerVisibility,
  type MapResponderRoute,
  type MapResponderViewModel,
  type SelectedMapEntity,
  type SnapshotCluster,
  type SnapshotGeofence,
  type SnapshotVillage,
  type ViewportBounds,
} from "@/lib/geo/live-map-utils";
import type { IncidentPriority } from "@/types";

interface LiveMapCanvasProps {
  bounds: ViewportBounds;
  layers: MapLayerVisibility;
  incidents: readonly MapIncidentViewModel[];
  responders: readonly MapResponderViewModel[];
  villages: readonly SnapshotVillage[];
  clusters: readonly SnapshotCluster[];
  geofences: readonly SnapshotGeofence[];
  obstructions: readonly LiveRouteObstruction[];
  hotspots?: readonly MapHotspotPoint[];
  responderRoutes?: readonly MapResponderRoute[];
  selectedEntity: SelectedMapEntity;
  onSelectEntity: (entity: SelectedMapEntity) => void;
  zoom: number;
  focusCoord: { latitude: number; longitude: number } | null;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onFocusSelected: () => void;
  loadingSnapshot: boolean;
  snapshotError: string | null;
  onRetrySnapshot: () => void;
  isDemoData: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  totalPlottedCount: number;
}

const PRIORITY_MARKER_STYLE: Record<
  IncidentPriority,
  {
    pinClass: string;
    haloClass: string;
    Icon: typeof OctagonAlert;
  }
> = {
  CRITICAL: {
    pinClass: "bg-danger text-white border-[#A43232]",
    haloClass: "bg-danger/14 border-danger/35",
    Icon: OctagonAlert,
  },
  HIGH: {
    pinClass: "bg-warning text-white border-[#946016]",
    haloClass: "bg-warning/14 border-warning/35",
    Icon: AlertTriangle,
  },
  MODERATE: {
    pinClass: "bg-[#68785B] text-white border-[#526146]",
    haloClass: "bg-[#68785B]/14 border-[#68785B]/35",
    Icon: AlertCircle,
  },
  LOW: {
    pinClass: "bg-primary text-white border-primary-hover",
    haloClass: "bg-primary/12 border-primary/30",
    Icon: ShieldCheck,
  },
  UNASSESSED: {
    pinClass: "bg-[#737D75] text-white border-[#5A635C]",
    haloClass: "bg-surface-recessed/70 border-border",
    Icon: CircleDashed,
  },
};

function computePanOffset(
  zoom: number,
  focusCoord: { latitude: number; longitude: number } | null,
  bounds: ViewportBounds,
): { tx: number; ty: number } {
  if (zoom <= 1 || !focusCoord) {
    return { tx: 0, ty: 0 };
  }
  const projected = projectCoordinate(
    focusCoord.latitude,
    focusCoord.longitude,
    bounds,
  );
  const maxShift = ((zoom - 1) / (2 * zoom)) * 100;
  const rawTx = 50 - projected.xPercent;
  const rawTy = 50 - projected.yPercent;
  return {
    tx: Math.max(-maxShift, Math.min(maxShift, rawTx)),
    ty: Math.max(-maxShift, Math.min(maxShift, rawTy)),
  };
}

export function LiveMapCanvas({
  bounds,
  layers,
  incidents,
  responders,
  villages,
  clusters,
  geofences,
  obstructions,
  hotspots = [],
  responderRoutes = [],
  selectedEntity,
  onSelectEntity,
  zoom,
  focusCoord,
  onZoomIn,
  onZoomOut,
  onResetView,
  onFocusSelected,
  loadingSnapshot,
  snapshotError,
  onRetrySnapshot,
  isDemoData,
  hasActiveFilters,
  onResetFilters,
  totalPlottedCount,
}: LiveMapCanvasProps) {
  const { tx, ty } = computePanOffset(zoom, focusCoord, bounds);

  const visibleIncidentPins = layers.incidents
    ? incidents.filter(
        (inc) => inc.hasValidCoords && inc.latitude !== null && inc.longitude !== null,
      )
    : [];
  const visibleResponderPins = layers.responders
    ? responders.filter(
        (resp) =>
          resp.hasValidCoords && resp.latitude !== null && resp.longitude !== null,
      )
    : [];
  const visibleVillages = layers.villages
    ? villages.filter((v) =>
        isValidCoordinate(v.center?.latitude, v.center?.longitude),
      )
    : [];
  const visibleClusters = layers.clusters
    ? clusters.filter((c) =>
        isValidCoordinate(c.centroid?.latitude, c.centroid?.longitude),
      )
    : [];
  const visibleObstructions = layers.obstructions
    ? obstructions.filter((o) => isValidCoordinate(o.latitude, o.longitude))
    : [];

  return (
    <div className="relative h-[440px] sm:h-[520px] lg:h-[580px] w-full overflow-hidden rounded-xl border border-border bg-[#F2F3EE]">
      {/* Transformable Ivory & Forest GIS Viewport */}
      <div
        className="absolute inset-0 transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{
          transformOrigin: "50% 50%",
          transform: `scale(${zoom}) translate(${tx}%, ${ty}%)`,
        }}
      >
        <svg
          viewBox="0 0 1000 620"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
        >
          {/* Base Pale Ivory Land */}
          <rect width="1000" height="620" fill="#F2F3EE" />

          {/* Subtle Geospatial Graticule */}
          <g stroke="#E3E7DF" strokeWidth="1" strokeDasharray="3 4">
            <line x1="200" y1="0" x2="200" y2="620" />
            <line x1="400" y1="0" x2="400" y2="620" />
            <line x1="600" y1="0" x2="600" y2="620" />
            <line x1="800" y1="0" x2="800" y2="620" />
            <line x1="0" y1="155" x2="1000" y2="155" />
            <line x1="0" y1="310" x2="1000" y2="310" />
            <line x1="0" y1="465" x2="1000" y2="465" />
          </g>

          {/* Muted Sage Reserve Corridors */}
          {layers.corridors && (
            <g>
              <path
                d="M40 45 C 180 25, 310 60, 390 140 C 460 215, 430 330, 345 380 C 245 435, 110 400, 50 300 C 12 225, 0 105, 40 45 Z"
                fill="#DCE7DD"
                stroke="#C9DACB"
                strokeWidth="1.2"
              />
              <path
                d="M555 55 C 700 30, 875 50, 955 145 C 995 200, 980 320, 905 375 C 815 435, 680 405, 600 320 C 520 235, 495 115, 555 55 Z"
                fill="#DCE7DD"
                stroke="#C9DACB"
                strokeWidth="1.2"
              />
              <path
                d="M310 410 C 415 365, 570 380, 650 450 C 700 495, 670 580, 580 595 C 480 610, 330 585, 280 515 C 250 475, 265 430, 310 410 Z"
                fill="#E3ECE2"
                stroke="#CFDDCF"
                strokeWidth="1.2"
              />
            </g>
          )}

          {/* Soft Blue Water Body & River */}
          <path
            d="M-20 365 C 145 350, 245 285, 385 300 C 520 315, 585 225, 730 235 C 855 242, 920 310, 1025 290"
            fill="none"
            stroke="#C8DCEB"
            strokeWidth="22"
            strokeLinecap="round"
          />
          <path
            d="M-20 365 C 145 350, 245 285, 385 300 C 520 315, 585 225, 730 235 C 855 242, 920 310, 1025 290"
            fill="none"
            stroke="#D6E6F2"
            strokeWidth="15"
            strokeLinecap="round"
          />

          {/* Subtle Grey Roads & Patrol Tracks */}
          <path
            d="M0 128 L 400 192 L 690 162 L 1000 225"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="5"
          />
          <path
            d="M0 128 L 400 192 L 690 162 L 1000 225"
            fill="none"
            stroke="#D3D8D0"
            strokeWidth="1.5"
          />
          <path
            d="M320 0 L 385 190 L 515 398 L 620 620"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.5"
          />
          <path
            d="M320 0 L 385 190 L 515 398 L 620 620"
            fill="none"
            stroke="#D3D8D0"
            strokeWidth="1.25"
          />
          <path
            d="M195 248 C 305 256, 460 250, 625 290 C 735 318, 825 370, 910 430"
            fill="none"
            stroke="#9BA89E"
            strokeWidth="1.5"
            strokeDasharray="6 5"
          />

          {/* Hotspot Density Layer */}
          {layers.hotspots &&
            hotspots
              .filter((spot) => isValidCoordinate(spot.latitude, spot.longitude))
              .map((spot, idx) => {
                const proj = projectCoordinate(
                  spot.latitude,
                  spot.longitude,
                  bounds,
                );
                const weight = Math.max(
                  0.25,
                  Math.min(1, spot.weight ?? spot.incidentCount / 5),
                );
                const cx = proj.xPercent * 10;
                const cy = proj.yPercent * 6.2;
                const outerR = 28 + weight * 38;
                const innerR = 14 + weight * 18;
                const isHigh = weight >= 0.7;
                return (
                  <g key={spot.id ?? `hotspot-${idx}`}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={outerR}
                      fill={
                        isHigh
                          ? "rgba(220, 38, 38, 0.12)"
                          : "rgba(245, 158, 11, 0.14)"
                      }
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={innerR}
                      fill={
                        isHigh
                          ? "rgba(220, 38, 38, 0.22)"
                          : "rgba(245, 158, 11, 0.24)"
                      }
                      stroke={isHigh ? "rgba(185, 28, 28, 0.45)" : "rgba(217, 119, 6, 0.45)"}
                      strokeWidth="1"
                    />
                  </g>
                );
              })}

          {/* Responder Dispatch Routes */}
          {layers.routes &&
            responderRoutes.map((route) => {
              const points = route.coordinates
                .filter(([lat, lng]) => isValidCoordinate(lat, lng))
                .map(([lat, lng]) => {
                  const proj = projectCoordinate(lat, lng, bounds);
                  return `${proj.xPercent * 10},${proj.yPercent * 6.2}`;
                })
                .join(" ");
              if (!points) return null;
              return (
                <polyline
                  key={route.id}
                  points={points}
                  fill="none"
                  stroke="#0D9488"
                  strokeWidth="2.5"
                  strokeDasharray="7 5"
                  strokeLinecap="round"
                  opacity="0.9"
                />
              );
            })}

          {/* PostGIS / Division Geofences */}
          {layers.geofences &&
            geofences.map((fence) => {
              const tier =
                fence.dynamicZoneLevel ??
                (fence.zoneType.toLowerCase().includes("critical")
                  ? "CRITICAL"
                  : fence.zoneType.toLowerCase().includes("conflict") ||
                      fence.zoneType.toLowerCase().includes("village") ||
                      fence.zoneType.toLowerCase().includes("alert")
                    ? "ALERT"
                    : "OBSERVATION");
              const isSelected =
                selectedEntity?.kind === "geofence" &&
                selectedEntity.id === fence.id;
              const stroke =
                tier === "CRITICAL"
                  ? "#DC2626"
                  : tier === "ALERT"
                    ? "#EA580C"
                    : "#D97706";
              const fill =
                tier === "CRITICAL"
                  ? "rgba(220, 38, 38, 0.14)"
                  : tier === "ALERT"
                    ? "rgba(234, 88, 12, 0.12)"
                    : "rgba(217, 119, 6, 0.10)";
              const dashArray = tier === "CRITICAL" ? undefined : "6 4";

              if (
                fence.fenceKind === "polygon" &&
                fence.polygonRing &&
                fence.polygonRing.length >= 3
              ) {
                const pointsAttr = fence.polygonRing
                  .filter((p) => isValidCoordinate(p.latitude, p.longitude))
                  .map((p) => {
                    const proj = projectCoordinate(
                      p.latitude,
                      p.longitude,
                      bounds,
                    );
                    return `${proj.xPercent * 10},${proj.yPercent * 6.2}`;
                  })
                  .join(" ");
                if (!pointsAttr) return null;
                return (
                  <polygon
                    key={fence.id}
                    points={pointsAttr}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected ? "3" : "1.75"}
                    strokeDasharray={dashArray}
                    className="cursor-pointer"
                    onClick={() =>
                      onSelectEntity({ kind: "geofence", id: fence.id })
                    }
                  />
                );
              }

              if (
                fence.center &&
                isValidCoordinate(fence.center.latitude, fence.center.longitude)
              ) {
                const proj = projectCoordinate(
                  fence.center.latitude,
                  fence.center.longitude,
                  bounds,
                );
                const radiusMeters = fence.radiusMeters ?? 1500;
                const radiusSvg = Math.max(
                  26,
                  Math.min(110, (radiusMeters / 1000) * 18),
                );
                return (
                  <g
                    key={fence.id}
                    className="cursor-pointer"
                    onClick={() =>
                      onSelectEntity({ kind: "geofence", id: fence.id })
                    }
                  >
                    <circle
                      cx={proj.xPercent * 10}
                      cy={proj.yPercent * 6.2}
                      r={radiusSvg}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected ? "3" : "1.75"}
                      strokeDasharray={dashArray}
                    />
                    <text
                      x={proj.xPercent * 10}
                      y={proj.yPercent * 6.2 - radiusSvg - 6}
                      textAnchor="middle"
                      fill="#526146"
                      fontSize="10"
                      fontWeight="600"
                    >
                      {fence.name}
                    </text>
                  </g>
                );
              }

              return null;
            })}
        </svg>

        {/* Geographic Clusters Layer */}
        {visibleClusters.map((cluster) => {
          const proj = projectCoordinate(
            cluster.centroid.latitude,
            cluster.centroid.longitude,
            bounds,
          );
          const isSelected =
            selectedEntity?.kind === "cluster" && selectedEntity.id === cluster.id;
          const isCorroborated = cluster.status === "corroborated";
          const isResolved = cluster.status === "resolved";
          return (
            <button
              key={`cluster-${cluster.id}`}
              type="button"
              onClick={() => onSelectEntity({ kind: "cluster", id: cluster.id })}
              style={{
                left: `${proj.xPercent}%`,
                top: `${proj.yPercent}%`,
              }}
              aria-label={`Cluster ${cluster.id}: ${cluster.incidentCount} incidents, ${cluster.status}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10 group"
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-20 w-20 rounded-full border-2 border-dashed transition-colors ${
                  isCorroborated
                    ? "bg-danger/8 border-danger/45"
                    : isResolved
                      ? "bg-surface-recessed/50 border-border"
                      : "bg-warning/10 border-warning/45"
                }`}
              />
              <span
                className={`relative inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium shadow-floating transition-transform ${
                  isCorroborated
                    ? "bg-[#FDF2F2] text-[#9E3232] border-[#E8BABA]"
                    : isResolved
                      ? "bg-surface text-text-secondary border-border"
                      : "bg-[#FBF5E8] text-[#946016] border-[#E6CFA2]"
                } ${
                  isSelected
                    ? "ring-2 ring-primary ring-offset-2 scale-[1.06]"
                    : "group-hover:scale-[1.03]"
                }`}
              >
                <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="gs-tabular">
                  Cluster ({cluster.incidentCount})
                </span>
              </span>
            </button>
          );
        })}

        {/* Villages & Settlements Layer */}
        {visibleVillages.map((village) => {
          const proj = projectCoordinate(
            village.center.latitude,
            village.center.longitude,
            bounds,
          );
          const isSelected =
            selectedEntity?.kind === "village" && selectedEntity.id === village.id;
          return (
            <button
              key={`village-${village.id}`}
              type="button"
              onClick={() => onSelectEntity({ kind: "village", id: village.id })}
              style={{
                left: `${proj.xPercent}%`,
                top: `${proj.yPercent}%`,
              }}
              aria-label={`Settlement ${village.name}`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-medium shadow-floating transition-transform ${
                isSelected
                  ? "bg-foreground text-surface border-foreground ring-2 ring-primary/40 scale-[1.05]"
                  : "bg-surface/95 text-foreground border-border hover:bg-surface-soft"
              }`}
            >
              <Home
                className={`h-3 w-3 shrink-0 ${
                  isSelected ? "text-surface" : "text-[#68785B]"
                }`}
                aria-hidden="true"
              />
              <span className="max-w-[115px] truncate">{village.name}</span>
            </button>
          );
        })}

        {/* Route Obstructions Layer */}
        {visibleObstructions.map((obs) => {
          const proj = projectCoordinate(obs.latitude, obs.longitude, bounds);
          const isSelected =
            selectedEntity?.kind === "obstruction" &&
            selectedEntity.id === obs.eventId;
          const isHigh =
            obs.severity.toUpperCase() === "HIGH" ||
            obs.severity.toUpperCase() === "BLOCKING";
          return (
            <button
              key={`obs-${obs.eventId}`}
              type="button"
              onClick={() =>
                onSelectEntity({ kind: "obstruction", id: obs.eventId })
              }
              style={{
                left: `${proj.xPercent}%`,
                top: `${proj.yPercent}%`,
              }}
              aria-label={`Route obstruction: ${obs.description}`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium shadow-floating transition-transform ${
                isHigh
                  ? "bg-[#F9EAEA] text-[#9E3232] border-[#DFB2B2]"
                  : "bg-[#F8F0DF] text-[#946016] border-[#E4CA96]"
              } ${isSelected ? "ring-2 ring-foreground scale-[1.06]" : "hover:scale-[1.03]"}`}
            >
              <Construction className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="max-w-[115px] truncate">{obs.description}</span>
            </button>
          );
        })}

        {/* Incident Markers Layer */}
        {visibleIncidentPins.map((inc) => {
          const proj = projectCoordinate(
            inc.latitude!,
            inc.longitude!,
            bounds,
          );
          const style = PRIORITY_MARKER_STYLE[inc.priority];
          const Icon = style.Icon;
          const isSelected =
            selectedEntity?.kind === "incident" && selectedEntity.id === inc.id;
          return (
            <div
              key={`inc-${inc.id}`}
              style={{
                left: `${proj.xPercent}%`,
                top: `${proj.yPercent}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
                  style.haloClass
                } ${
                  inc.priority === "CRITICAL"
                    ? "h-20 w-20"
                    : inc.priority === "HIGH"
                      ? "h-14 w-14"
                      : "h-10 w-10"
                }`}
              />
              <button
                type="button"
                onClick={() => onSelectEntity({ kind: "incident", id: inc.id })}
                aria-label={`Incident ${inc.code}: ${inc.title} (${inc.priority})`}
                className={`relative flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-floating transition-transform ${
                  style.pinClass
                } ${
                  isSelected
                    ? "ring-2 ring-foreground ring-offset-2 ring-offset-surface scale-[1.07]"
                    : "hover:scale-[1.03]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-mono">{inc.code}</span>
              </button>
            </div>
          );
        })}

        {/* Responder Markers Layer */}
        {visibleResponderPins.map((resp) => {
          const proj = projectCoordinate(
            resp.latitude!,
            resp.longitude!,
            bounds,
          );
          const isSelected =
            selectedEntity?.kind === "responder" && selectedEntity.id === resp.id;
          const isOffDuty = resp.availability === "OFF_DUTY";
          return (
            <button
              key={`resp-${resp.id}`}
              type="button"
              onClick={() => onSelectEntity({ kind: "responder", id: resp.id })}
              style={{
                left: `${proj.xPercent}%`,
                top: `${proj.yPercent}%`,
              }}
              aria-label={`Responder ${resp.unitCode}: ${resp.availability}`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-medium shadow-floating transition-transform ${
                isOffDuty
                  ? "bg-surface-secondary text-text-secondary border-border"
                  : "bg-primary text-white border-primary-hover"
              } ${
                isSelected
                  ? "ring-2 ring-foreground ring-offset-2 ring-offset-surface scale-[1.07]"
                  : "hover:scale-[1.03]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  resp.telemetrySource === "socket" && !resp.isStale
                    ? "bg-[#BFE2CA]"
                    : resp.isStale
                      ? "bg-[#F3D19C]"
                      : "bg-white/75"
                }`}
              />
              <span className="font-mono">{resp.unitCode}</span>
            </button>
          );
        })}
      </div>

      {/* Top-Left Coordinate & Mode Indicator */}
      <div className="gs-floating absolute left-3.5 top-3.5 z-30 flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] font-medium text-text-secondary max-w-[calc(100%-64px)]">
        <Compass className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
        <span>
          {isDemoData
            ? "Schematic demo sector"
            : "PostGIS division frame"}
        </span>
        <span className="text-border">|</span>
        <span className="font-mono text-text-muted gs-tabular">
          {bounds.centerLat.toFixed(2)}° N, {bounds.centerLng.toFixed(2)}° E
        </span>
        {zoom > 1 && (
          <>
            <span className="text-border">|</span>
            <span className="font-mono text-foreground gs-tabular">
              {zoom.toFixed(2)}x
            </span>
          </>
        )}
      </div>

      {/* Top-Right Floating Neumorphic Zoom & Focus Controls */}
      <div
        className="absolute right-3.5 top-3.5 z-30 flex flex-col gap-1.5"
        aria-label="Map viewport controls"
      >
        <button
          type="button"
          onClick={onZoomIn}
          disabled={zoom >= 1.85}
          title="Zoom in"
          aria-label="Zoom in"
          className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-foreground disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          disabled={zoom <= 1}
          title="Zoom out"
          aria-label="Zoom out"
          className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-foreground disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onFocusSelected}
          disabled={!focusCoord}
          title={
            focusCoord
              ? "Focus selected marker"
              : "Select a plotted feature to focus"
          }
          aria-label="Focus selected marker"
          className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-primary disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onResetView}
          disabled={zoom === 1 && !selectedEntity}
          title="Reset map zoom and selection"
          aria-label="Reset map zoom"
          className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-text-secondary hover:text-foreground disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Bottom-Left Compact Cartographic Legend */}
      <div className="gs-floating absolute bottom-3.5 left-3.5 z-30 hidden sm:flex flex-wrap items-center gap-3 rounded-xl px-3 py-1.5 text-[11px] font-medium text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-danger" />
          Critical
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-warning" />
          High
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#68785B]" />
          Moderate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary" />
          Low / Responder
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Home className="h-3 w-3 text-[#68785B]" aria-hidden="true" />
          Village
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3 w-3 text-warning" aria-hidden="true" />
          Cluster
        </span>
      </div>

      {/* Honest State Overlays (Loading, Snapshot Unavailable, Empty, Filter-Empty) */}
      {loadingSnapshot && (
        <div className="gs-floating absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-xl px-4 py-2.5 text-[12px] font-medium text-foreground">
          Loading division geospatial snapshot...
        </div>
      )}

      {!loadingSnapshot && snapshotError && totalPlottedCount === 0 && (
        <div className="gs-floating absolute left-1/2 top-1/2 z-30 w-[min(360px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-4 text-center">
          <StatusBadge tone="warning">Snapshot unavailable</StatusBadge>
          <p className="mt-2 text-[13px] font-medium text-foreground">
            Unable to load geospatial division snapshot
          </p>
          <p className="mt-1 text-[12px] text-text-secondary">
            {snapshotError}
          </p>
          <button
            type="button"
            onClick={onRetrySnapshot}
            className="gs-btn-secondary mt-3 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry snapshot
          </button>
        </div>
      )}

      {!loadingSnapshot &&
        !snapshotError &&
        totalPlottedCount === 0 && (
          <div className="gs-floating absolute left-1/2 top-1/2 z-30 w-[min(340px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-4 text-center">
            <p className="text-[13px] font-medium text-foreground">
              {hasActiveFilters
                ? "No plotted features match current filters"
                : "No plotted geographic coordinates in this division"}
            </p>
            <p className="mt-1 text-[12px] text-text-secondary">
              {hasActiveFilters
                ? "Adjust search or layer filters to restore matching markers."
                : "Incidents without coordinates remain accessible in the incident queue."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="gs-btn-secondary mt-3 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
              >
                Reset filters
              </button>
            )}
          </div>
        )}
    </div>
  );
}
