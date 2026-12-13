"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Compass, LocateFixed, MapPin } from "lucide-react";
import { OdishaLeafletMap } from "@/components/map/odisha-leaflet-map";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import type {
  MapGeofenceOverlay,
  MapObstructionOverlay,
  MapResponderMarker,
  MapZonePlaceholder,
} from "@/types";

interface GeospatialMapPlaceholderProps {
  zones: readonly MapZonePlaceholder[];
  responders?: readonly MapResponderMarker[];
  geofences?: readonly MapGeofenceOverlay[];
  obstructions?: readonly MapObstructionOverlay[];
  subtitle?: string;
  liveMapHref?: string;
  resolveIncidentHref?: (zoneId: string) => string | null;
}

type LayerOverlayMode = "all" | "incidents" | "responders";

const RISK_STYLE: Record<
  MapZonePlaceholder["riskLevel"],
  {
    label: string;
    tone: "critical" | "warning" | "olive";
    leafletRisk: "CRITICAL" | "HIGH" | "MODERATE";
  }
> = {
  critical: {
    label: "Critical Exposure",
    tone: "critical",
    leafletRisk: "CRITICAL",
  },
  elevated: {
    label: "Elevated Watch",
    tone: "warning",
    leafletRisk: "HIGH",
  },
  monitored: {
    label: "Monitored Sector",
    tone: "olive",
    leafletRisk: "MODERATE",
  },
};

function gridToOdishaCoords(pos: { topPercent: number; leftPercent: number }): {
  lat: number;
  lng: number;
} {
  // Map 0..100% schematic grid onto central Odisha corridor (20.1°–21.6°N, 84.3°–86.1°E)
  const lat = Number((21.6 - (pos.topPercent / 100) * 1.5).toFixed(4));
  const lng = Number((84.3 + (pos.leftPercent / 100) * 1.8).toFixed(4));
  return { lat, lng };
}

export function GeospatialMapPlaceholder({
  zones,
  responders = [],
  geofences: explicitGeofences,
  obstructions = [],
  subtitle = "Interactive Odisha corridor map · OpenStreetMap",
  liveMapHref,
  resolveIncidentHref,
}: GeospatialMapPlaceholderProps) {
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    zones[1]?.id ?? zones[0]?.id ?? "",
  );
  const [layerMode, setLayerMode] = useState<LayerOverlayMode>("all");
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
  } | null>(null);

  const selectedZone =
    zones.find((zone) => zone.id === selectedZoneId) ?? zones[0] ?? null;

  const showIncidents = layerMode === "all" || layerMode === "incidents";
  const showResponders = layerMode === "all" || layerMode === "responders";

  const resolveZoneCoords = (zone: MapZonePlaceholder) =>
    typeof zone.latitude === "number" &&
    typeof zone.longitude === "number" &&
    Number.isFinite(zone.latitude) &&
    Number.isFinite(zone.longitude)
      ? { lat: zone.latitude, lng: zone.longitude }
      : gridToOdishaCoords(zone.gridPosition);

  const incidentPins = useMemo(() => {
    if (!showIncidents) return [];
    return zones.map((zone) => {
      const coords = resolveZoneCoords(zone);
      return {
        id: zone.id,
        lat: coords.lat,
        lng: coords.lng,
        label: zone.code,
        riskLevel: RISK_STYLE[zone.riskLevel].leafletRisk,
        selected: selectedZone?.id === zone.id,
        onClick: () => {
          setSelectedZoneId(zone.id);
          setFocusTarget({ lat: coords.lat, lng: coords.lng, zoom: 10 });
        },
      };
    });
  }, [showIncidents, zones, selectedZone?.id]);

  const responderPins = useMemo(() => {
    if (!showResponders) return [];
    return responders.map((unit) => {
      const coords =
        typeof unit.latitude === "number" &&
        typeof unit.longitude === "number" &&
        Number.isFinite(unit.latitude) &&
        Number.isFinite(unit.longitude)
          ? { lat: unit.latitude, lng: unit.longitude }
          : gridToOdishaCoords(unit.gridPosition);
      return {
        id: unit.id,
        lat: coords.lat,
        lng: coords.lng,
        label: unit.callsign,
        isLive: unit.status === "en-route",
      };
    });
  }, [showResponders, responders]);

  const geofences = useMemo(() => {
    if (!showIncidents) return [];
    if (explicitGeofences && explicitGeofences.length > 0) {
      return explicitGeofences;
    }
    return zones.map((zone) => {
      const coords = resolveZoneCoords(zone);
      return {
        id: `gf-${zone.id}`,
        lat: coords.lat,
        lng: coords.lng,
        name: zone.name,
        radiusMeters: zone.riskLevel === "critical" ? 6500 : 4200,
      };
    });
  }, [showIncidents, explicitGeofences, zones]);

  const handleFocusPrimary = () => {
    const primary = selectedZone ?? zones[1] ?? zones[0];
    if (!primary) return;
    setSelectedZoneId(primary.id);
    const coords = resolveZoneCoords(primary);
    setFocusTarget({ lat: coords.lat, lng: coords.lng, zoom: 10 });
  };

  return (
    <SurfaceCard
      elevation="raised"
      padding="md"
      className="flex flex-col gap-4 h-full"
    >
      <SectionHeader
        title="Geospatial Operations Map"
        subtitle={subtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Map layer visibility"
              className="gs-surface-recessed inline-flex items-center gap-1 rounded-xl p-1"
            >
              {(
                [
                  { id: "all", label: "All Layers" },
                  { id: "incidents", label: "Incidents" },
                  { id: "responders", label: "Responders" },
                ] as const
              ).map((option) => {
                const active = layerMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setLayerMode(option.id)}
                    className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-all ${
                      active
                        ? "bg-surface text-foreground shadow-floating"
                        : "text-text-secondary hover:text-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            {liveMapHref && (
              <Link
                href={liveMapHref}
                className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
              >
                Live Map
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        }
      />

      {/* Interactive Leaflet Map Canvas */}
      <div className="relative isolate">
        <OdishaLeafletMap
          heightClass="h-[340px]"
          center={[20.84, 85.11]}
          zoom={9}
          incidents={incidentPins}
          responders={responderPins}
          geofences={geofences}
          obstructions={obstructions}
          focusTarget={focusTarget}
        />

        <div className="gs-floating pointer-events-none absolute left-14 top-3 z-[400] hidden sm:flex items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] font-medium text-text-secondary">
          <Compass className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>Odisha Sector</span>
          <span className="text-border">|</span>
          <span className="font-mono text-text-muted gs-tabular">
            20.84° N, 85.11° E
          </span>
        </div>

        <button
          type="button"
          onClick={handleFocusPrimary}
          title="Focus primary incident sector"
          aria-label="Focus primary incident sector"
          className="gs-floating absolute right-3 top-3 z-[400] flex h-8 w-8 items-center justify-center rounded-xl text-primary"
        >
          <LocateFixed className="h-4 w-4" />
        </button>

        <div className="gs-floating pointer-events-none absolute bottom-3 left-3 z-[400] hidden sm:flex items-center gap-3.5 rounded-xl px-3 py-1.5 text-[11px] font-medium text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-danger" />
            Critical incident
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-warning" />
            Elevated watch
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#68785B]" />
            Monitored
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-primary" />
            Responder unit
          </span>
        </div>
      </div>

      {/* Selected Sector Summary Strip */}
      {selectedZone && (
        <div className="gs-surface-soft flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-[13px]">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <MapPin
              className="h-4 w-4 text-primary shrink-0"
              aria-hidden="true"
            />
            <span className="font-mono text-[12px] font-semibold text-foreground">
              {selectedZone.code}
            </span>
            <span className="text-text-muted">·</span>
            <span className="font-medium text-foreground">
              {selectedZone.name}
            </span>
            <StatusBadge tone={RISK_STYLE[selectedZone.riskLevel].tone}>
              {RISK_STYLE[selectedZone.riskLevel].label}
            </StatusBadge>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px] text-text-secondary gs-tabular">
            <span>
              Nearby units:{" "}
              <strong className="font-semibold text-foreground">
                {selectedZone.activeUnits}
              </strong>
            </span>
            <span>
              Sightings:{" "}
              <strong className="font-semibold text-foreground">
                {selectedZone.recentSightings}
              </strong>
            </span>
            {selectedZone.settlementsNearby !== undefined && (
              <span>
                Settlements:{" "}
                <strong className="font-semibold text-foreground">
                  {selectedZone.settlementsNearby}
                </strong>
              </span>
            )}
            {resolveIncidentHref?.(selectedZone.id) && (
              <Link
                href={resolveIncidentHref(selectedZone.id) ?? "#"}
                className="inline-flex items-center gap-1 font-medium text-primary hover:text-primary-hover"
              >
                Open incident
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}
