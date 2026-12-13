"use client";

import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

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
  lat: number;
  lng: number;
  name: string;
  radiusMeters?: number;
}

export interface LeafletObstructionPin {
  id: string;
  lat: number;
  lng: number;
  severity: string;
  description: string;
}

interface OdishaLeafletMapProps {
  incidents?: readonly LeafletIncidentPin[];
  responders?: readonly LeafletResponderPin[];
  geofences?: readonly LeafletGeofenceZone[];
  obstructions?: readonly LeafletObstructionPin[];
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

export function OdishaLeafletMap({
  incidents = [],
  responders = [],
  geofences = [],
  obstructions = [],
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
  useEffect(() => {
    mapClickRef.current = onMapClick;
  }, [onMapClick]);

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

      for (const zone of geofences) {
        L.circle([zone.lat, zone.lng], {
          radius: zone.radiusMeters ?? 3500,
          color: "#B7791F",
          weight: 1.5,
          dashArray: "6 5",
          fillColor: "#B7791F",
          fillOpacity: 0.12,
        })
          .bindTooltip(escapeHtml(zone.name), { direction: "top" })
          .addTo(group);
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
        const icon = L.divIcon({
          className: "gs-leaflet-div-icon",
          html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;background:#B7791F;border:1px solid #8A5A12;color:#ffffff;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.3);"><span>⚠ ${escapeHtml(ob.severity)}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        L.marker([ob.lat, ob.lng], { icon })
          .bindTooltip(escapeHtml(ob.description), { direction: "top" })
          .addTo(group);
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
  }, [incidents, responders, geofences, obstructions, pinMarker]);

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
