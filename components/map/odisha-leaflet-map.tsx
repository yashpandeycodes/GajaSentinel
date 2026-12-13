"use client";

import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import type {
  DynamicConflictZoneLevel,
  GeoCoordinate,
  SelectedMapEntity,
} from "@/lib/geo/live-map-utils";

export interface LeafletIncidentPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  riskLevel: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
  selected?: boolean;
  onClick?: () => void;
}

export interface LeafletResponderPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  isLive?: boolean;
  selected?: boolean;
  onClick?: () => void;
}

export interface LeafletGeofenceZone {
  id: string;
  lat?: number;
  lng?: number;
  name: string;
  radiusMeters?: number;
  polygonRing?: readonly GeoCoordinate[];
  zoneType?: string;
  dynamicLevel?: DynamicConflictZoneLevel;
  selected?: boolean;
  onClick?: () => void;
}

export interface LeafletObstructionPin {
  id: string;
  lat: number;
  lng: number;
  severity: string;
  description: string;
  selected?: boolean;
  onClick?: () => void;
}

export interface LeafletVillagePin {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
  center?: GeoCoordinate;
  population?: number;
  selected?: boolean;
  onClick?: () => void;
}

export interface LeafletClusterZone {
  id: string;
  lat?: number;
  lng?: number;
  centroid?: GeoCoordinate;
  radiusMeters?: number;
  incidentCount: number;
  verifiedCount?: number;
  status: "advisory" | "corroborated" | "resolved";
  selected?: boolean;
  onClick?: () => void;
}

export interface LeafletHotspotPoint {
  id?: string;
  label: string;
  latitude: number;
  longitude: number;
  incidentCount: number;
  weight?: number;
}

export interface LeafletResponderRoute {
  id: string;
  responderLabel: string;
  incidentLabel: string;
  coordinates: Array<[number, number]>;
}

interface OdishaLeafletMapProps {
  incidents?: readonly LeafletIncidentPin[];
  responders?: readonly LeafletResponderPin[];
  geofences?: readonly LeafletGeofenceZone[];
  obstructions?: readonly LeafletObstructionPin[];
  villages?: readonly LeafletVillagePin[];
  clusters?: readonly LeafletClusterZone[];
  hotspots?: readonly LeafletHotspotPoint[];
  responderRoutes?: readonly LeafletResponderRoute[];
  showCorridors?: boolean;
  onSelectEntity?: (entity: SelectedMapEntity) => void;
  pinMarker?: { lat: number; lng: number; label?: string } | null;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  center?: [number, number];
  zoom?: number;
  focusTarget?: { lat: number; lng: number; zoom?: number } | null;
  heightClass?: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getIncidentColor(riskLevel: LeafletIncidentPin["riskLevel"]): {
  bg: string;
  border: string;
} {
  switch (riskLevel) {
    case "CRITICAL":
      return { bg: "#C24141", border: "#8E2A2A" };
    case "HIGH":
      return { bg: "#B7791F", border: "#8A5A12" };
    case "MODERATE":
      return { bg: "#426A9C", border: "#2E4D73" };
    default:
      return { bg: "#245C43", border: "#1B4934" };
  }
}

const ODISHA_WILDLIFE_CORRIDORS: ReadonlyArray<{
  id: string;
  name: string;
  coordinates: Array<[number, number]>;
}> = [
  {
    id: "corridor-similipal-hadgarh",
    name: "Similipal–Hadgarh–Kuldiha Elephant Corridor",
    coordinates: [
      [21.65, 86.28],
      [21.45, 86.32],
      [21.28, 86.36],
      [21.22, 86.52],
    ],
  },
  {
    id: "corridor-satkosia-mahanadi",
    name: "Satkosia–Mahanadi Riverine Corridor",
    coordinates: [
      [20.72, 84.72],
      [20.61, 84.88],
      [20.54, 85.05],
      [20.49, 85.22],
    ],
  },
  {
    id: "corridor-chandaka-kapilash",
    name: "Chandaka–Dampara–Kapilash Forest Link",
    coordinates: [
      [20.36, 85.72],
      [20.48, 85.68],
      [20.68, 85.76],
      [20.82, 85.64],
    ],
  },
];

function getGeofenceTierStyle(zone: LeafletGeofenceZone): Leaflet.PathOptions {
  const tier =
    zone.dynamicLevel ??
    (zone.zoneType?.toLowerCase().includes("critical")
      ? "CRITICAL"
      : zone.zoneType?.toLowerCase().includes("alert") ||
          zone.zoneType?.toLowerCase().includes("conflict")
        ? "ALERT"
        : "OBSERVATION");

  const baseWeight = zone.selected ? 1.5 : 0;
  if (tier === "CRITICAL") {
    return {
      color: "#DC2626",
      weight: 2.5 + baseWeight,
      fillColor: "#EF4444",
      fillOpacity: zone.selected ? 0.28 : 0.2,
    };
  }
  if (tier === "ALERT") {
    return {
      color: "#EA580C",
      weight: 2 + baseWeight,
      dashArray: "8 4",
      fillColor: "#F97316",
      fillOpacity: zone.selected ? 0.24 : 0.16,
    };
  }
  return {
    color: "#D97706",
    weight: 1.5 + baseWeight,
    dashArray: "6 5",
    fillColor: "#F59E0B",
    fillOpacity: zone.selected ? 0.18 : 0.12,
  };
}

export function OdishaLeafletMap({
  incidents = [],
  responders = [],
  geofences = [],
  obstructions = [],
  villages = [],
  clusters = [],
  hotspots = [],
  responderRoutes = [],
  showCorridors = false,
  onSelectEntity,
  pinMarker = null,
  onMapClick,
  center = [20.65, 85.15],
  zoom = 8,
  focusTarget = null,
  heightClass = "h-[430px]",
}: OdishaLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerGroupRef = useRef<Leaflet.LayerGroup | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const mapClickRef = useRef(onMapClick);
  const selectEntityRef = useRef(onSelectEntity);
  useEffect(() => {
    mapClickRef.current = onMapClick;
  }, [onMapClick]);
  useEffect(() => {
    selectEntityRef.current = onSelectEntity;
  }, [onSelectEntity]);

  // Initialize Leaflet map once on mount
  useEffect(() => {
    let cancelled = false;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        center,
        zoom,
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 18,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      map.on("click", (evt: Leaflet.LeafletMouseEvent) => {
        mapClickRef.current?.({
          lat: Number(evt.latlng.lat.toFixed(6)),
          lng: Number(evt.latlng.lng.toFixed(6)),
        });
      });
      mapRef.current = map;
      layerGroupRef.current = group;
    }

    void initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render markers & geofences whenever data changes
  useEffect(() => {
    let active = true;

    async function syncLayers() {
      const L = leafletRef.current ?? (await import("leaflet"));
      if (!active || !mapRef.current || !layerGroupRef.current) return;

      const group = layerGroupRef.current;
      group.clearLayers();

      if (showCorridors) {
        for (const corridor of ODISHA_WILDLIFE_CORRIDORS) {
          L.polyline(corridor.coordinates, {
            color: "#245C43",
            weight: 8,
            opacity: 0.24,
            dashArray: "10 8",
            lineCap: "round",
          })
            .bindTooltip(escapeHtml(corridor.name), { sticky: true })
            .addTo(group);
        }
      }

      for (const spot of hotspots) {
        if (!Number.isFinite(spot.latitude) || !Number.isFinite(spot.longitude)) {
          continue;
        }
        const weight = Math.max(0.25, Math.min(1, spot.weight ?? spot.incidentCount / 5));
        L.circle([spot.latitude, spot.longitude], {
          radius: 1800 + Math.round(weight * 2800),
          stroke: false,
          fillColor: weight >= 0.7 ? "#DC2626" : "#F59E0B",
          fillOpacity: 0.14 + weight * 0.14,
          interactive: false,
        }).addTo(group);

        L.circle([spot.latitude, spot.longitude], {
          radius: 750 + Math.round(weight * 1200),
          color: weight >= 0.7 ? "#B91C1C" : "#D97706",
          weight: 1,
          opacity: 0.45,
          fillColor: weight >= 0.7 ? "#EF4444" : "#F59E0B",
          fillOpacity: 0.24 + weight * 0.18,
        })
          .bindTooltip(
            `${escapeHtml(spot.label)} · ${spot.incidentCount} incident${spot.incidentCount === 1 ? "" : "s"}`,
            { direction: "top" },
          )
          .addTo(group);
      }

      for (const zone of geofences) {
        const style = getGeofenceTierStyle(zone);
        const tierBadge = zone.dynamicLevel ? ` (${zone.dynamicLevel})` : "";
        let layer: Leaflet.Layer | null = null;

        if (zone.polygonRing && zone.polygonRing.length >= 3) {
          const ringCoords: Array<[number, number]> = zone.polygonRing
            .filter((pt) => Number.isFinite(pt.latitude) && Number.isFinite(pt.longitude))
            .map((pt) => [pt.latitude, pt.longitude]);
          if (ringCoords.length >= 3) {
            layer = L.polygon(ringCoords, style);
          }
        } else if (
          typeof zone.lat === "number" &&
          typeof zone.lng === "number" &&
          Number.isFinite(zone.lat) &&
          Number.isFinite(zone.lng)
        ) {
          layer = L.circle([zone.lat, zone.lng], {
            radius: zone.radiusMeters ?? 3500,
            ...style,
          });
        }

        if (layer) {
          layer
            .bindTooltip(`${escapeHtml(zone.name)}${escapeHtml(tierBadge)}`, {
              direction: "top",
            })
            .addTo(group);
          layer.on("click", () => {
            if (zone.onClick) {
              zone.onClick();
            } else {
              selectEntityRef.current?.({ kind: "geofence", id: zone.id });
            }
          });
        }
      }

      for (const cluster of clusters) {
        const lat = cluster.lat ?? cluster.centroid?.latitude;
        const lng = cluster.lng ?? cluster.centroid?.longitude;
        if (
          typeof lat !== "number" ||
          typeof lng !== "number" ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lng)
        ) {
          continue;
        }
        const isCorroborated = cluster.status === "corroborated";
        const isResolved = cluster.status === "resolved";
        const color = isCorroborated
          ? "#C24141"
          : isResolved
            ? "#64748B"
            : "#D97706";
        const circle = L.circle([lat, lng], {
          radius: cluster.radiusMeters ?? 1400,
          color,
          weight: cluster.selected ? 3 : 1.75,
          dashArray: "5 4",
          fillColor: color,
          fillOpacity: cluster.selected ? 0.24 : 0.14,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4;"><strong>Spatial Cluster</strong><br/>Incidents: ${cluster.incidentCount}${typeof cluster.verifiedCount === "number" ? ` (${cluster.verifiedCount} verified)` : ""}<br/>Status: ${escapeHtml(cluster.status)}</div>`,
          )
          .addTo(group);

        circle.on("click", () => {
          if (cluster.onClick) {
            cluster.onClick();
          } else {
            selectEntityRef.current?.({ kind: "cluster", id: cluster.id });
          }
        });
      }

      for (const route of responderRoutes) {
        if (route.coordinates.length < 2) continue;
        L.polyline(route.coordinates, {
          color: "#0D9488",
          weight: 3,
          dashArray: "8 6",
          opacity: 0.88,
        })
          .bindTooltip(
            `${escapeHtml(route.responderLabel)} → ${escapeHtml(route.incidentLabel)}`,
            { sticky: true },
          )
          .addTo(group);
      }

      for (const village of villages) {
        const lat = village.lat ?? village.center?.latitude;
        const lng = village.lng ?? village.center?.longitude;
        if (
          typeof lat !== "number" ||
          typeof lng !== "number" ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lng)
        ) {
          continue;
        }
        const bg = village.selected ? "#1F2937" : "#FFFFFF";
        const color = village.selected ? "#FFFFFF" : "#374151";
        const border = village.selected ? "#245C43" : "#CBD5E1";
        const icon = L.divIcon({
          className: "gs-leaflet-div-icon",
          html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:7px;background:${bg};border:1.5px solid ${border};color:${color};font-size:10.5px;font-weight:600;white-space:nowrap;box-shadow:0 2px 5px rgba(0,0,0,0.18);"><span>⌂</span><span>${escapeHtml(village.name)}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        const popLabel =
          typeof village.population === "number"
            ? ` (Pop. ${village.population.toLocaleString()})`
            : "";
        const marker = L.marker([lat, lng], { icon })
          .bindTooltip(`${escapeHtml(village.name)}${popLabel}`, {
            direction: "top",
          })
          .addTo(group);
        marker.on("click", () => {
          if (village.onClick) {
            village.onClick();
          } else {
            selectEntityRef.current?.({ kind: "village", id: village.id });
          }
        });
      }

      for (const inc of incidents) {
        const colors = getIncidentColor(inc.riskLevel);
        const ringStyle = inc.selected
          ? "box-shadow:0 0 0 3px #ffffff, 0 4px 10px rgba(0,0,0,0.35); transform:scale(1.06);"
          : "box-shadow:0 2px 6px rgba(0,0,0,0.3);";
        const icon = L.divIcon({
          className: "gs-leaflet-div-icon",
          html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9999px;background:${colors.bg};border:1.5px solid ${colors.border};color:#ffffff;font-size:11px;font-weight:600;white-space:nowrap;${ringStyle}"><span style="width:6px;height:6px;border-radius:9999px;background:#ffffff;display:inline-block;"></span><span>${escapeHtml(inc.label)}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([inc.lat, inc.lng], { icon }).addTo(group);
        if (inc.onClick) {
          marker.on("click", inc.onClick);
        }
      }

      for (const resp of responders) {
        const bg = resp.isLive ? "#2F855A" : "#245C43";
        const border = resp.isLive ? "#1B5738" : "#1B4934";
        const ringStyle = resp.selected
          ? "box-shadow:0 0 0 3px #ffffff, 0 4px 10px rgba(0,0,0,0.35); transform:scale(1.06);"
          : "box-shadow:0 2px 6px rgba(0,0,0,0.3);";
        const icon = L.divIcon({
          className: "gs-leaflet-div-icon",
          html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:8px;background:${bg};border:1.5px solid ${border};color:#ffffff;font-size:11px;font-weight:600;white-space:nowrap;${ringStyle}"><span style="width:6px;height:6px;border-radius:9999px;background:#BFE2CA;display:inline-block;"></span><span>${escapeHtml(resp.label)}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([resp.lat, resp.lng], { icon }).addTo(group);
        if (resp.onClick) {
          marker.on("click", resp.onClick);
        }
      }

      for (const ob of obstructions) {
        const ringStyle = ob.selected
          ? "box-shadow:0 0 0 3px #ffffff, 0 4px 10px rgba(0,0,0,0.35); transform:scale(1.06);"
          : "box-shadow:0 2px 6px rgba(0,0,0,0.3);";
        const icon = L.divIcon({
          className: "gs-leaflet-div-icon",
          html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;background:#B7791F;border:1px solid #8A5A12;color:#ffffff;font-size:10px;font-weight:700;white-space:nowrap;${ringStyle}"><span>⚠ ${escapeHtml(ob.severity)}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([ob.lat, ob.lng], { icon })
          .bindTooltip(escapeHtml(ob.description), { direction: "top" })
          .addTo(group);
        marker.on("click", () => {
          if (ob.onClick) {
            ob.onClick();
          } else {
            selectEntityRef.current?.({ kind: "obstruction", id: ob.id });
          }
        });
      }

      if (pinMarker) {
        const icon = L.divIcon({
          className: "gs-leaflet-div-icon",
          html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:9999px;background:#245C43;border:2px solid #ffffff;color:#ffffff;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.35);transform:translate(-50%,-100%);"><span style="width:7px;height:7px;border-radius:9999px;background:#4ADE80;display:inline-block;"></span><span>${escapeHtml(pinMarker.label ?? "Sighting Pin")}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker([pinMarker.lat, pinMarker.lng], { icon }).addTo(group);
      }
    }

    void syncLayers();

    return () => {
      active = false;
    };
  }, [
    incidents,
    responders,
    geofences,
    obstructions,
    villages,
    clusters,
    hotspots,
    responderRoutes,
    showCorridors,
    pinMarker,
  ]);

  // Smoothly pan/zoom when focusTarget updates
  useEffect(() => {
    if (!focusTarget || !mapRef.current) return;
    mapRef.current.setView(
      [focusTarget.lat, focusTarget.lng],
      focusTarget.zoom ?? 11,
      { animate: true },
    );
  }, [focusTarget]);

  return (
    <div
      className={`gs-leaflet-map relative w-full overflow-hidden rounded-xl border border-border ${heightClass}`}
    >
      <div ref={containerRef} className="h-full w-full z-0" />
    </div>
  );
}
