"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  Compass,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
} from "lucide-react";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { MapResponderMarker, MapZonePlaceholder } from "@/types";

interface GeospatialMapPlaceholderProps {
  zones: readonly MapZonePlaceholder[];
  responders?: readonly MapResponderMarker[];
  subtitle?: string;
  liveMapHref?: string;
  resolveIncidentHref?: (zoneId: string) => string | null;
}

type LayerOverlayMode = "all" | "incidents" | "responders";

const RISK_STYLE: Record<
  MapZonePlaceholder["riskLevel"],
  {
    pinBg: string;
    haloBg: string;
    label: string;
    tone: "critical" | "warning" | "olive";
  }
> = {
  critical: {
    pinBg: "bg-danger text-white border-[#A43232]",
    haloBg: "bg-danger/12 border-danger/35",
    label: "Critical Exposure",
    tone: "critical",
  },
  elevated: {
    pinBg: "bg-warning text-white border-[#946016]",
    haloBg: "bg-warning/12 border-warning/35",
    label: "Elevated Watch",
    tone: "warning",
  },
  monitored: {
    pinBg: "bg-[#68785B] text-white border-[#526146]",
    haloBg: "bg-[#68785B]/12 border-[#68785B]/35",
    label: "Monitored Sector",
    tone: "olive",
  },
};

export function GeospatialMapPlaceholder({
  zones,
  responders = [],
  subtitle = "Schematic cartographic preview · GIS engine offline",
  liveMapHref,
  resolveIncidentHref,
}: GeospatialMapPlaceholderProps) {
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    zones[1]?.id ?? zones[0]?.id ?? "",
  );
  const [layerMode, setLayerMode] = useState<LayerOverlayMode>("all");

  const selectedZone =
    zones.find((zone) => zone.id === selectedZoneId) ?? zones[0] ?? null;

  const showIncidents = layerMode === "all" || layerMode === "incidents";
  const showResponders = layerMode === "all" || layerMode === "responders";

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
              aria-label="Schematic layer visibility"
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

      {/* Light Cartographic Schematic Viewport */}
      <div className="relative h-[360px] sm:h-[420px] w-full overflow-hidden rounded-xl border border-border bg-[#F1F2EC]">
        {/* Light GIS Vector Cartography (Land, Forest Reserves, Water Body, Roads) */}
        <svg
          viewBox="0 0 900 460"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
        >
          {/* Base Pale Ivory Land */}
          <rect width="900" height="460" fill="#F2F3EE" />

          {/* Subtle Terrain Contours */}
          <path
            d="M-20 120 Q 180 90 340 140 T 680 110 T 930 150"
            fill="none"
            stroke="#E5E8E0"
            strokeWidth="1.5"
          />
          <path
            d="M-20 340 Q 210 300 410 350 T 760 315 T 930 340"
            fill="none"
            stroke="#E5E8E0"
            strokeWidth="1.5"
          />

          {/* Muted Sage Forest Reserve Regions */}
          <path
            d="M35 35 C 150 20, 275 45, 345 110 C 405 165, 385 255, 310 295 C 220 340, 95 315, 45 235 C 10 175, 0 80, 35 35 Z"
            fill="#DCE7DD"
            stroke="#C9DACB"
            strokeWidth="1.2"
          />
          <path
            d="M490 45 C 625 25, 780 40, 855 115 C 895 155, 880 250, 815 290 C 735 335, 610 315, 535 250 C 460 185, 435 90, 490 45 Z"
            fill="#DCE7DD"
            stroke="#C9DACB"
            strokeWidth="1.2"
          />
          <path
            d="M275 305 C 365 270, 505 280, 575 335 C 620 370, 595 435, 515 445 C 425 455, 295 435, 250 385 C 225 355, 235 320, 275 305 Z"
            fill="#E3ECE2"
            stroke="#CFDDCF"
            strokeWidth="1.2"
          />

          {/* Soft Blue Water Body & River */}
          <path
            d="M-20 275 C 120 265, 210 215, 335 225 C 460 235, 515 170, 645 175 C 760 180, 825 230, 925 215"
            fill="none"
            stroke="#C8DCEB"
            strokeWidth="20"
            strokeLinecap="round"
          />
          <path
            d="M-20 275 C 120 265, 210 215, 335 225 C 460 235, 515 170, 645 175 C 760 180, 825 230, 925 215"
            fill="none"
            stroke="#D6E6F2"
            strokeWidth="14"
            strokeLinecap="round"
          />
          {/* Waterhole / Reservoir */}
          <ellipse
            cx="405"
            cy="345"
            rx="42"
            ry="22"
            fill="#D4E4F0"
            stroke="#B9CFE0"
            strokeWidth="1.2"
          />

          {/* Subtle Grey Roads & Patrol Tracks */}
          <path
            d="M0 95 L 360 142 L 620 120 L 900 168"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="5"
          />
          <path
            d="M0 95 L 360 142 L 620 120 L 900 168"
            fill="none"
            stroke="#D3D8D0"
            strokeWidth="1.5"
          />
          <path
            d="M285 0 L 345 140 L 460 295 L 555 460"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.5"
          />
          <path
            d="M285 0 L 345 140 L 460 295 L 555 460"
            fill="none"
            stroke="#D3D8D0"
            strokeWidth="1.25"
          />
          {/* Dashed Forest Patrol Track */}
          <path
            d="M175 185 C 275 190, 415 185, 560 215 C 660 235, 740 275, 815 320"
            fill="none"
            stroke="#9BA89E"
            strokeWidth="1.5"
            strokeDasharray="5 5"
          />

          {/* Restrained Geographic Labels */}
          <text
            x="115"
            y="165"
            fill="#5D7060"
            fontSize="11"
            fontWeight="500"
            letterSpacing="0.02em"
          >
            North Corridor Reserve
          </text>
          <text
            x="635"
            y="120"
            fill="#5D7060"
            fontSize="11"
            fontWeight="500"
            letterSpacing="0.02em"
          >
            East Basin Forest
          </text>
          <text
            x="345"
            y="392"
            fill="#5D7060"
            fontSize="11"
            fontWeight="500"
            letterSpacing="0.02em"
          >
            Teak Ridge Reserve
          </text>
          <text
            x="235"
            y="245"
            fill="#4B6E8C"
            fontSize="10"
            fontWeight="500"
          >
            Mahanadi Tributary
          </text>
          <text
            x="665"
            y="348"
            fill="#6E7870"
            fontSize="10"
            fontWeight="500"
          >
            Settlement Cluster 3
          </text>
        </svg>

        {/* Top-left Schematic Indicator */}
        <div className="gs-floating absolute left-3.5 top-3.5 z-10 flex items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] font-medium text-text-secondary">
          <Compass className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>Schematic preview</span>
          <span className="text-border">|</span>
          <span className="font-mono text-text-muted gs-tabular">
            20.84° N, 85.11° E
          </span>
        </div>

        {/* Floating White Neumorphic Map Controls */}
        <div
          className="absolute right-3.5 top-3.5 z-10 flex flex-col gap-1.5"
          aria-label="Schematic map controls"
        >
          <button
            type="button"
            onClick={() =>
              setLayerMode((prev) =>
                prev === "all"
                  ? "incidents"
                  : prev === "incidents"
                    ? "responders"
                    : "all",
              )
            }
            title="Cycle schematic layers"
            aria-label="Cycle schematic layers"
            className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-foreground"
          >
            <Layers className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled
            aria-disabled="true"
            title="Zoom controls available after GIS engine integration"
            className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-text-muted opacity-75 cursor-not-allowed"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled
            aria-disabled="true"
            title="Zoom controls available after GIS engine integration"
            className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-text-muted opacity-75 cursor-not-allowed"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedZoneId(zones[1]?.id ?? zones[0]?.id ?? "")}
            title="Focus primary incident sector"
            aria-label="Focus primary incident sector"
            className="gs-floating flex h-8 w-8 items-center justify-center rounded-xl text-primary"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        </div>

        {/* Translucent Exposure Zones & Incident Markers */}
        {showIncidents &&
          zones.map((zone) => {
            const style = RISK_STYLE[zone.riskLevel];
            const isSelected = selectedZone?.id === zone.id;
            return (
              <div
                key={zone.id}
                style={{
                  top: `${zone.gridPosition.topPercent}%`,
                  left: `${zone.gridPosition.leftPercent}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                {/* Translucent Exposure Ring */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border ${style.haloBg} ${
                    zone.riskLevel === "critical" ? "h-24 w-24" : "h-16 w-16"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setSelectedZoneId(zone.id)}
                  className={`relative z-10 flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-floating transition-transform ${style.pinBg} ${
                    isSelected
                      ? "ring-2 ring-surface ring-offset-2 ring-offset-foreground/20 scale-[1.04]"
                      : "hover:scale-[1.02]"
                  }`}
                >
                  <span className="font-mono">{zone.code}</span>
                </button>
              </div>
            );
          })}

        {/* Forest-Green Responder Markers */}
        {showResponders &&
          responders.map((unit) => (
            <div
              key={unit.id}
              style={{
                top: `${unit.gridPosition.topPercent}%`,
                left: `${unit.gridPosition.leftPercent}%`,
              }}
              title={`${unit.callsign} · ${unit.sector} (${unit.status})`}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex items-center gap-1 rounded-lg bg-primary px-2 py-0.5 text-[11px] font-medium text-white border border-primary-hover shadow-floating"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-[#BFE2CA]"
                aria-hidden="true"
              />
              <span className="font-mono">{unit.callsign}</span>
            </div>
          ))}

        {/* Bottom-left Compact Cartographic Legend */}
        <div className="gs-floating absolute bottom-3.5 left-3.5 z-10 hidden sm:flex items-center gap-3.5 rounded-xl px-3 py-1.5 text-[11px] font-medium text-text-secondary">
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
