"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  BellPlus,
  CheckCircle2,
  Construction,
  Home,
  Layers,
  LocateFixed,
  MapPin,
  Radio,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  OfficerVerificationBadge,
  OperationalStatusBadge,
  PriorityBadge,
  ResponderAvailabilityBadge,
} from "@/components/officer/incident-badges";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { LiveRouteObstruction } from "@/hooks/use-realtime-socket";
import type {
  MapIncidentViewModel,
  MapResponderViewModel,
  SelectedMapEntity,
  SnapshotCluster,
  SnapshotGeofence,
  SnapshotVillage,
} from "@/lib/geo/live-map-utils";

interface EntityDetailsPanelProps {
  selectedEntity: SelectedMapEntity;
  incidents: readonly MapIncidentViewModel[];
  responders: readonly MapResponderViewModel[];
  villages: readonly SnapshotVillage[];
  clusters: readonly SnapshotCluster[];
  geofences?: readonly SnapshotGeofence[];
  obstructions: readonly LiveRouteObstruction[];
  onSelectEntity: (entity: SelectedMapEntity) => void;
  onFocusOnMap: () => void;
  onClose: () => void;
  onQuickVerify?: (incidentId: string) => Promise<void> | void;
  onOpenAssign?: (incidentId: string) => void;
  onPrefillAlert?: (incident: MapIncidentViewModel) => void;
  verifyingIncidentId?: string | null;
}

export function EntityDetailsPanel({
  selectedEntity,
  incidents,
  responders,
  villages,
  clusters,
  geofences = [],
  obstructions,
  onSelectEntity,
  onFocusOnMap,
  onClose,
  onQuickVerify,
  onOpenAssign,
  onPrefillAlert,
  verifyingIncidentId = null,
}: EntityDetailsPanelProps) {
  if (!selectedEntity) {
    return (
      <SurfaceCard elevation="soft" padding="md">
        <div className="flex items-start gap-3 text-[13px] text-text-secondary">
          <MapPin
            className="mt-0.5 h-4 w-4 text-primary shrink-0"
            aria-hidden="true"
          />
          <div>
            <p className="font-medium text-foreground">
              Select a map feature or queue incident
            </p>
            <p className="mt-0.5 text-[12px] text-text-secondary">
              Click any incident, responder unit, settlement, cluster, or route
              obstruction to inspect metadata and open linked operational routes.
            </p>
          </div>
        </div>
      </SurfaceCard>
    );
  }

  if (selectedEntity.kind === "incident") {
    const incident = incidents.find((item) => item.id === selectedEntity.id);
    if (!incident) return null;

    return (
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px] font-semibold text-primary">
                {incident.code}
              </span>
              <PriorityBadge priority={incident.priority} />
              <OfficerVerificationBadge
                status={incident.verificationStatus}
                compact
              />
              <OperationalStatusBadge
                status={incident.operationalStatus}
                compact
              />
            </div>
            <h3 className="text-[15px] font-semibold text-foreground leading-snug">
              {incident.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity details"
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2 lg:grid-cols-3">
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">General locality</p>
            <p className="mt-0.5 font-medium text-foreground">
              {incident.generalLocation}
            </p>
            <p className="text-[11px] text-text-secondary">
              {incident.districtOrArea}
            </p>
          </div>

          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Coordinates</p>
            {incident.hasValidCoords &&
            incident.latitude !== null &&
            incident.longitude !== null ? (
              <p className="mt-0.5 font-mono text-foreground gs-tabular">
                {incident.latitude.toFixed(4)}° N,{" "}
                {incident.longitude.toFixed(4)}° E
              </p>
            ) : (
              <p className="mt-0.5 text-text-secondary">
                No valid GPS coordinates recorded
              </p>
            )}
          </div>

          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">
              Reports & responder assignment
            </p>
            <p className="mt-0.5 font-medium text-foreground gs-tabular">
              {incident.associatedReportCount} linked sighting
              {incident.associatedReportCount === 1 ? "" : "s"}
            </p>
            <p className="text-[11px] text-text-secondary">
              {incident.assignedResponderName ?? "Awaiting unit assignment"}
            </p>
          </div>
        </div>

        {incident.settlementExposures.length > 0 && (
          <div className="gs-surface-soft rounded-xl px-3 py-2 text-[12px]">
            <p className="text-[11px] font-medium text-text-secondary">
              Recorded settlement exposure notes (
              {incident.settlementExposures.length})
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              {incident.settlementExposures.map((exp) => (
                <span
                  key={exp.id}
                  className="rounded-lg border border-border bg-surface px-2 py-0.5 text-[11px] text-foreground"
                >
                  {exp.settlementName} ({exp.estimatedProximityLabel})
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {onQuickVerify &&
            incident.hasOperationsMatch &&
            incident.verificationStatus !== "VERIFIED" && (
              <button
                type="button"
                disabled={verifyingIncidentId === incident.id}
                onClick={() => void onQuickVerify(incident.id)}
                className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {verifyingIncidentId === incident.id
                  ? "Verifying..."
                  : "Quick Verify"}
              </button>
            )}
          {onOpenAssign && incident.hasOperationsMatch && (
            <button
              type="button"
              onClick={() => onOpenAssign(incident.id)}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              {incident.assignedResponderId ? "Reassign Patrol" : "Assign Patrol"}
            </button>
          )}
          {onPrefillAlert && (
            <button
              type="button"
              onClick={() => onPrefillAlert(incident)}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              <BellPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Draft Alert
            </button>
          )}
          {incident.hasOperationsMatch ? (
            <Link
              href={`/officer/incidents/${incident.id}`}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              Open Incident Detail
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              href="/officer/incidents"
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              View Incident Queue
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {incident.hasValidCoords && (
            <button
              type="button"
              onClick={onFocusOnMap}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              Focus on map
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            Close details
          </button>
        </div>
      </SurfaceCard>
    );
  }

  if (selectedEntity.kind === "responder") {
    const responder = responders.find((r) => r.id === selectedEntity.id);
    if (!responder) return null;

    return (
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="font-mono text-[12px] font-semibold text-foreground">
                {responder.unitCode}
              </span>
              <ResponderAvailabilityBadge status={responder.availability} />
              <StatusBadge tone={responder.isStale ? "warning" : "success"}>
                {responder.telemetrySource === "socket"
                  ? "Live Socket telemetry"
                  : responder.telemetrySource === "snapshot"
                    ? "Snapshot position"
                    : "Sector check-in"}
              </StatusBadge>
            </div>
            <h3 className="text-[15px] font-semibold text-foreground">
              {responder.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity details"
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-3">
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Operational sector</p>
            <p className="mt-0.5 font-medium text-foreground">
              {responder.operationalArea}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Telemetry freshness</p>
            <p className="mt-0.5 font-medium text-foreground gs-tabular">
              {responder.telemetryAgeLabel}
              {responder.isStale ? " (stale)" : ""}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Coordinates</p>
            <p className="mt-0.5 font-mono text-foreground gs-tabular">
              {responder.hasValidCoords &&
              responder.latitude !== null &&
              responder.longitude !== null
                ? `${responder.latitude.toFixed(4)}° N, ${responder.longitude.toFixed(4)}° E`
                : "No live GPS coordinates"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link
            href="/officer/responders"
            className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            View Field Responders
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          {responder.currentIncidentId && (
            <Link
              href={`/officer/incidents/${responder.currentIncidentId}`}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              Open {responder.currentIncidentCode ?? "Assigned Incident"}
            </Link>
          )}
          {responder.hasValidCoords && (
            <button
              type="button"
              onClick={onFocusOnMap}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              Focus on map
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            Close details
          </button>
        </div>
      </SurfaceCard>
    );
  }

  if (selectedEntity.kind === "village") {
    const village = villages.find((v) => v.id === selectedEntity.id);
    if (!village) return null;

    return (
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Home className="h-4 w-4 text-[#68785B]" aria-hidden="true" />
              <StatusBadge tone="olive">Village / Settlement</StatusBadge>
            </div>
            <h3 className="text-[15px] font-semibold text-foreground">
              {village.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity details"
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-3">
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Coordinates</p>
            <p className="mt-0.5 font-mono text-foreground gs-tabular">
              {village.center.latitude.toFixed(4)}° N,{" "}
              {village.center.longitude.toFixed(4)}° E
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Population record</p>
            <p className="mt-0.5 font-medium text-foreground gs-tabular">
              {typeof village.population === "number"
                ? village.population.toLocaleString()
                : "Not provided in snapshot"}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Nearest proximity</p>
            <p className="mt-0.5 font-medium text-foreground gs-tabular">
              {typeof village.distanceMeters === "number"
                ? `${(village.distanceMeters / 1000).toFixed(2)} km`
                : "Division spatial anchor"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onFocusOnMap}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            Focus on map
          </button>
          <button
            type="button"
            onClick={onClose}
            className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            Close details
          </button>
        </div>
      </SurfaceCard>
    );
  }

  if (selectedEntity.kind === "cluster") {
    const cluster = clusters.find((c) => c.id === selectedEntity.id);
    if (!cluster) return null;

    return (
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="h-4 w-4 text-warning" aria-hidden="true" />
              <StatusBadge
                tone={
                  cluster.status === "corroborated"
                    ? "critical"
                    : cluster.status === "resolved"
                      ? "neutral"
                      : "warning"
                }
              >
                Cluster · {cluster.status}
              </StatusBadge>
            </div>
            <h3 className="text-[15px] font-semibold text-foreground gs-tabular">
              Spatial Cluster ({cluster.incidentCount} incidents ·{" "}
              {cluster.verifiedCount} verified)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity details"
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Centroid & radius</p>
            <p className="mt-0.5 font-mono text-foreground gs-tabular">
              {cluster.centroid.latitude.toFixed(4)}° N,{" "}
              {cluster.centroid.longitude.toFixed(4)}° E · {cluster.radiusMeters}m
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Clustered incident IDs</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {cluster.incidentIds.map((incId) => (
                <button
                  key={incId}
                  type="button"
                  onClick={() => onSelectEntity({ kind: "incident", id: incId })}
                  className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-primary hover:bg-primary-soft"
                >
                  {incId.slice(0, 8)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onFocusOnMap}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            Focus on map
          </button>
          <button
            type="button"
            onClick={onClose}
            className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            Close details
          </button>
        </div>
      </SurfaceCard>
    );
  }

  if (selectedEntity.kind === "geofence") {
    const geofence = geofences.find((g) => g.id === selectedEntity.id);
    if (!geofence) return null;

    const tier = geofence.dynamicZoneLevel ?? "OBSERVATION";
    const tierTone =
      tier === "CRITICAL"
        ? "critical"
        : tier === "ALERT"
          ? "warning"
          : "olive";

    return (
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <StatusBadge tone={tierTone}>
                {geofence.dynamicZoneLevel
                  ? `Dynamic Zone · ${tier}`
                  : `Geofence · ${geofence.zoneType}`}
              </StatusBadge>
              <StatusBadge tone="neutral">
                {geofence.fenceKind === "polygon" ? "Polygon" : "Circle"}
              </StatusBadge>
            </div>
            <h3 className="text-[15px] font-semibold text-foreground">
              {geofence.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity details"
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-3">
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Zone classification</p>
            <p className="mt-0.5 font-medium text-foreground">
              {geofence.zoneType.replaceAll("_", " ")}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Geometry</p>
            <p className="mt-0.5 font-mono text-foreground gs-tabular">
              {geofence.polygonRing && geofence.polygonRing.length >= 3
                ? `${geofence.polygonRing.length} polygon vertices`
                : geofence.center
                  ? `${geofence.center.latitude.toFixed(4)}° N, ${geofence.center.longitude.toFixed(4)}° E`
                  : "Division boundary"}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3 py-2">
            <p className="text-[11px] text-text-muted">Buffer / Scope</p>
            <p className="mt-0.5 font-medium text-foreground gs-tabular">
              {typeof geofence.radiusMeters === "number"
                ? `${geofence.radiusMeters.toLocaleString()} m radius`
                : geofence.divisionId ?? "Division geofence"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onFocusOnMap}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            Focus on map
          </button>
          <button
            type="button"
            onClick={onClose}
            className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            Close details
          </button>
        </div>
      </SurfaceCard>
    );
  }

  const obstruction = obstructions.find(
    (o) => o.eventId === selectedEntity.id,
  );
  if (!obstruction) return null;

  return (
    <SurfaceCard elevation="raised" padding="md" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Construction className="h-4 w-4 text-warning" aria-hidden="true" />
            <StatusBadge
              tone={
                obstruction.severity.toUpperCase() === "HIGH" ||
                obstruction.severity.toUpperCase() === "BLOCKING"
                  ? "critical"
                  : "warning"
              }
            >
              Route Obstruction · {obstruction.severity}
            </StatusBadge>
            <StatusBadge tone="neutral">
              Radius {obstruction.radiusMeters}m
            </StatusBadge>
          </div>
          <h3 className="text-[15px] font-semibold text-foreground">
            {obstruction.description}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close entity details"
          className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Coordinates</p>
          <p className="mt-0.5 font-mono text-foreground gs-tabular">
            {obstruction.latitude.toFixed(4)}° N,{" "}
            {obstruction.longitude.toFixed(4)}° E
          </p>
        </div>
        <div className="gs-surface-soft rounded-xl px-3 py-2">
          <p className="text-[11px] text-text-muted">Reported timestamp</p>
          <p className="mt-0.5 text-foreground gs-tabular">
            {new Date(obstruction.timestamp).toLocaleString()}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {obstruction.incidentId && (
          <Link
            href={`/officer/incidents/${obstruction.incidentId}`}
            className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            Open Linked Incident
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
        <button
          type="button"
          onClick={onFocusOnMap}
          className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
        >
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          Focus on map
        </button>
        <button
          type="button"
          onClick={onClose}
          className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium"
        >
          Close details
        </button>
      </div>
    </SurfaceCard>
  );
}
