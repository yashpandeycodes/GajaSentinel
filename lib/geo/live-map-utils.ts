import { INCIDENT_PRIORITY_CONFIG } from "@/config/officer-statuses";
import type {
  LiveResponderLocation,
  LiveResponderStatus,
} from "@/hooks/use-realtime-socket";
import type {
  HerdCountOption,
  Incident,
  IncidentPriority,
  OfficerVerificationStatus,
  OperationalStatus,
  ResponderAvailabilityStatus,
  ResponderSummary,
} from "@/types";

export interface GeoCoordinate {
  latitude: number;
  longitude: number;
}

export type MapLayerKey =
  | "incidents"
  | "responders"
  | "villages"
  | "clusters"
  | "geofences"
  | "obstructions"
  | "hotspots"
  | "routes"
  | "corridors";

export type MapLayerVisibility = Record<MapLayerKey, boolean>;

export const DEFAULT_MAP_LAYERS: MapLayerVisibility = {
  incidents: true,
  responders: true,
  villages: true,
  clusters: true,
  geofences: true,
  obstructions: true,
  hotspots: true,
  routes: true,
  corridors: true,
};

export type DynamicConflictZoneLevel = "OBSERVATION" | "ALERT" | "CRITICAL";

export function classifyDynamicConflictZone(params: {
  verified: boolean;
  priority: IncidentPriority | string;
  nearbyVillageCount?: number;
}): DynamicConflictZoneLevel {
  void params.nearbyVillageCount;
  if (!params.verified) {
    return "OBSERVATION";
  }
  const normalizedPriority = String(params.priority ?? "").trim().toUpperCase();
  if (normalizedPriority === "CRITICAL") {
    return "CRITICAL";
  }
  return "ALERT";
}

export interface MapHotspotPoint {
  id?: string;
  label: string;
  latitude: number;
  longitude: number;
  incidentCount: number;
  weight?: number;
}

export interface MapResponderRoute {
  id: string;
  responderLabel: string;
  incidentLabel: string;
  coordinates: Array<[number, number]>;
}

export interface SnapshotIncident {
  id: string;
  title: string;
  riskLevel: string;
  status: string;
  latitude: number;
  longitude: number;
  locationName?: string;
  elephantCount?: number | null;
  updatedAt?: string;
}

export interface SnapshotResponder {
  id: string;
  name?: string;
  unitCode?: string;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
  lastUpdatedAt?: string | null;
}

export interface SnapshotGeofence {
  id: string;
  name: string;
  divisionId?: string;
  zoneType: string;
  fenceKind?: "circle" | "polygon";
  center?: GeoCoordinate;
  radiusMeters?: number;
  polygonRing?: readonly GeoCoordinate[];
  dynamicZoneLevel?: DynamicConflictZoneLevel;
}

export interface SnapshotVillage {
  id: string;
  name: string;
  divisionId?: string;
  population?: number;
  distanceMeters?: number;
  center: GeoCoordinate;
}

export interface SnapshotCluster {
  id: string;
  divisionId?: string;
  centroid: GeoCoordinate;
  radiusMeters: number;
  incidentCount: number;
  verifiedCount: number;
  status: "advisory" | "corroborated" | "resolved";
  windowStart?: string;
  windowEnd?: string;
  incidentIds: readonly string[];
}

export interface GeoSnapshotPayload {
  success: boolean;
  divisionId: string;
  realtimeConnected: boolean;
  incidents: SnapshotIncident[];
  responders: SnapshotResponder[];
  geofences: SnapshotGeofence[];
  villages: SnapshotVillage[];
  clusters: SnapshotCluster[];
  candidates?: unknown[];
  timestamp: string;
  message?: string;
  error?: string;
}

export interface MapIncidentViewModel {
  id: string;
  code: string;
  title: string;
  generalLocation: string;
  districtOrArea: string;
  priority: IncidentPriority;
  verificationStatus: OfficerVerificationStatus;
  operationalStatus: OperationalStatus;
  latitude: number | null;
  longitude: number | null;
  hasValidCoords: boolean;
  coordinatesLabel?: string;
  assignedResponderId?: string;
  assignedResponderName?: string;
  associatedReportCount: number;
  elephantCount?: number | null;
  settlementExposures: Incident["settlementExposures"];
  reportedAtIso: string;
  updatedAtIso: string;
  summary?: string;
  hasOperationsMatch: boolean;
  sourceKind: "merged" | "snapshot-only" | "operations-only" | "demo";
}

export interface MapResponderViewModel {
  id: string;
  unitCode: string;
  name: string;
  operationalArea: string;
  availability: ResponderAvailabilityStatus;
  latitude: number | null;
  longitude: number | null;
  hasValidCoords: boolean;
  lastLocationUpdateIso?: string;
  currentIncidentId?: string;
  currentIncidentCode?: string;
  telemetryAgeLabel: string;
  isStale: boolean;
  telemetrySource: "socket" | "snapshot" | "none";
}

export type SelectedMapEntity =
  | { kind: "incident"; id: string }
  | { kind: "responder"; id: string }
  | { kind: "village"; id: string }
  | { kind: "cluster"; id: string }
  | { kind: "geofence"; id: string }
  | { kind: "obstruction"; id: string }
  | null;

export type MapDateWindowFilter = "ALL" | "LAST_24H" | "LAST_7D" | "LAST_30D";
export type MapElephantCountFilter = "ALL" | "2_PLUS" | "5_PLUS";

export interface MapFilterState {
  query: string;
  priority: "ALL" | IncidentPriority;
  verificationStatus: "ALL" | OfficerVerificationStatus;
  operationalStatus: "ALL" | OperationalStatus;
  assignment: "ALL" | "ASSIGNED" | "UNASSIGNED";
  responderAvailability: "ALL" | ResponderAvailabilityStatus;
  sector: string;
  dateWindow?: MapDateWindowFilter;
  minElephantCount?: MapElephantCountFilter;
}

export const DEFAULT_MAP_FILTERS: MapFilterState = {
  query: "",
  priority: "ALL",
  verificationStatus: "ALL",
  operationalStatus: "ALL",
  assignment: "ALL",
  responderAvailability: "ALL",
  sector: "ALL",
  dateWindow: "ALL",
  minElephantCount: "ALL",
};

export interface ViewportBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  centerLat: number;
  centerLng: number;
}

const DEFAULT_BOUNDS: ViewportBounds = {
  minLat: 20.68,
  maxLat: 21.0,
  minLng: 84.96,
  maxLng: 85.28,
  centerLat: 20.84,
  centerLng: 85.12,
};

export function isValidCoordinate(
  lat: number | null | undefined,
  lng: number | null | undefined,
): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

export function parseCoordinatesLabel(label?: string): GeoCoordinate | null {
  if (!label) return null;
  const directional = label.match(
    /(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?/i,
  );
  if (!directional) return null;

  let lat = Number.parseFloat(directional[1]);
  let lng = Number.parseFloat(directional[3]);
  if (directional[2]?.toUpperCase() === "S") lat = -Math.abs(lat);
  if (directional[4]?.toUpperCase() === "W") lng = -Math.abs(lng);

  if (!isValidCoordinate(lat, lng)) return null;
  return { latitude: lat, longitude: lng };
}

export function normalizeIncidentRisk(raw?: string): IncidentPriority {
  const normalized = (raw ?? "").trim().toUpperCase();
  switch (normalized) {
    case "CRITICAL":
      return "CRITICAL";
    case "HIGH":
      return "HIGH";
    case "MODERATE":
    case "MEDIUM":
      return "MODERATE";
    case "LOW":
      return "LOW";
    default:
      return "UNASSESSED";
  }
}

export function normalizeOperationalStatus(raw?: string): OperationalStatus {
  const normalized = (raw ?? "").trim().toUpperCase();
  switch (normalized) {
    case "OPEN":
      return "OPEN";
    case "AWAITING_ASSIGNMENT":
    case "PENDING":
      return "AWAITING_ASSIGNMENT";
    case "ASSIGNED":
      return "ASSIGNED";
    case "RESPONDING":
    case "IN_PROGRESS":
      return "RESPONDING";
    case "MONITORING":
      return "MONITORING";
    case "RESOLVED":
    case "CLOSED":
      return "RESOLVED";
    default:
      return "OPEN";
  }
}

export function normalizeResponderAvailability(
  raw?: string,
): ResponderAvailabilityStatus {
  const normalized = (raw ?? "").trim().toUpperCase();
  switch (normalized) {
    case "AVAILABLE":
      return "AVAILABLE";
    case "DISPATCHED":
    case "EN_ROUTE":
    case "ASSIGNED":
      return "ASSIGNED";
    case "ON_SCENE":
    case "RESPONDING":
    case "BUSY":
      return "RESPONDING";
    case "UNAVAILABLE":
    case "OFF_DUTY":
    case "OFFLINE":
      return "OFF_DUTY";
    default:
      return "OFF_DUTY";
  }
}

export function formatTelemetryAge(
  iso?: string | null,
  nowMs = Date.now(),
): { label: string; isStale: boolean } {
  if (!iso) {
    return { label: "No GPS timestamp", isStale: true };
  }
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return { label: "Unknown update time", isStale: true };
  }
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) {
    return { label: `${diffSec}s ago`, isStale: false };
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return { label: `${diffMin}m ago`, isStale: diffMin > 10 };
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return { label: `${diffHours}h ago`, isStale: true };
  }
  return {
    label: new Date(parsed).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    }),
    isStale: true,
  };
}

export function computeViewportBounds(
  coords: readonly GeoCoordinate[],
): ViewportBounds {
  const valid = coords.filter((c) => isValidCoordinate(c.latitude, c.longitude));
  if (valid.length === 0) {
    return DEFAULT_BOUNDS;
  }

  let minLat = valid[0].latitude;
  let maxLat = valid[0].latitude;
  let minLng = valid[0].longitude;
  let maxLng = valid[0].longitude;

  for (const point of valid) {
    if (point.latitude < minLat) minLat = point.latitude;
    if (point.latitude > maxLat) maxLat = point.latitude;
    if (point.longitude < minLng) minLng = point.longitude;
    if (point.longitude > maxLng) maxLng = point.longitude;
  }

  const rawLatSpan = maxLat - minLat;
  const rawLngSpan = maxLng - minLng;
  const minSpan = 0.05;
  const latPad = Math.max(rawLatSpan * 0.22, (minSpan - rawLatSpan) / 2, 0.015);
  const lngPad = Math.max(rawLngSpan * 0.22, (minSpan - rawLngSpan) / 2, 0.015);

  const paddedMinLat = minLat - latPad;
  const paddedMaxLat = maxLat + latPad;
  const paddedMinLng = minLng - lngPad;
  const paddedMaxLng = maxLng + lngPad;

  return {
    minLat: paddedMinLat,
    maxLat: paddedMaxLat,
    minLng: paddedMinLng,
    maxLng: paddedMaxLng,
    centerLat: (paddedMinLat + paddedMaxLat) / 2,
    centerLng: (paddedMinLng + paddedMaxLng) / 2,
  };
}

export function projectCoordinate(
  lat: number,
  lng: number,
  bounds: ViewportBounds,
): { xPercent: number; yPercent: number } {
  const lngSpan = Math.max(bounds.maxLng - bounds.minLng, 0.0001);
  const latSpan = Math.max(bounds.maxLat - bounds.minLat, 0.0001);

  const rawX = ((lng - bounds.minLng) / lngSpan) * 100;
  const rawY = ((bounds.maxLat - lat) / latSpan) * 100;

  return {
    xPercent: Math.min(93, Math.max(7, rawX)),
    yPercent: Math.min(91, Math.max(9, rawY)),
  };
}

function parseHerdCountMinimum(
  value?: HerdCountOption | number | null,
): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  switch (value) {
    case "1":
      return 1;
    case "2_TO_3":
      return 2;
    case "4_TO_6":
      return 4;
    case "7_PLUS":
      return 7;
    default:
      return null;
  }
}

export function buildMergedMapIncidents(params: {
  snapshotIncidents: readonly SnapshotIncident[];
  operationsIncidents: readonly Incident[];
  isDemoData: boolean;
}): MapIncidentViewModel[] {
  const { snapshotIncidents, operationsIncidents, isDemoData } = params;

  if (isDemoData) {
    return [...operationsIncidents]
      .sort(
        (a, b) =>
          INCIDENT_PRIORITY_CONFIG[b.priority].rank -
            INCIDENT_PRIORITY_CONFIG[a.priority].rank ||
          Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso),
      )
      .map((inc) => {
        const parsed = parseCoordinatesLabel(inc.coordinatesLabel);
        return {
          id: inc.id,
          code: inc.code,
          title: inc.title,
          generalLocation: inc.generalLocation,
          districtOrArea: inc.districtOrArea,
          priority: inc.priority,
          verificationStatus: inc.verificationStatus,
          operationalStatus: inc.operationalStatus,
          latitude: parsed?.latitude ?? null,
          longitude: parsed?.longitude ?? null,
          hasValidCoords: Boolean(parsed),
          coordinatesLabel: inc.coordinatesLabel,
          assignedResponderId: inc.assignedResponderId,
          assignedResponderName: inc.activeAssignment?.responderName,
          associatedReportCount: Math.max(inc.associatedReportIds.length, 1),
          elephantCount: parseHerdCountMinimum(inc.elephantCount),
          settlementExposures: inc.settlementExposures,
          reportedAtIso: inc.reportedAtIso,
          updatedAtIso: inc.updatedAtIso,
          summary: inc.summary,
          hasOperationsMatch: true,
          sourceKind: "demo",
        };
      });
  }

  const opsById = new Map(operationsIncidents.map((inc) => [inc.id, inc]));
  const seenIds = new Set<string>();
  const merged: MapIncidentViewModel[] = [];

  for (const snap of snapshotIncidents) {
    seenIds.add(snap.id);
    const ops = opsById.get(snap.id);
    const valid = isValidCoordinate(snap.latitude, snap.longitude);
    const priority = ops
      ? ops.priority
      : normalizeIncidentRisk(snap.riskLevel);
    merged.push({
      id: snap.id,
      code: ops?.code ?? `INC-${snap.id.slice(0, 6).toUpperCase()}`,
      title: ops?.title ?? snap.title,
      generalLocation:
        ops?.generalLocation ??
        snap.locationName ??
        "Division geospatial feature",
      districtOrArea: ops?.districtOrArea ?? "Assigned Division",
      priority,
      verificationStatus: ops?.verificationStatus ?? "PENDING_REVIEW",
      operationalStatus:
        ops?.operationalStatus ?? normalizeOperationalStatus(snap.status),
      latitude: valid ? snap.latitude : null,
      longitude: valid ? snap.longitude : null,
      hasValidCoords: valid,
      coordinatesLabel: valid
        ? `${snap.latitude.toFixed(4)}° N, ${snap.longitude.toFixed(4)}° E`
        : ops?.coordinatesLabel,
      assignedResponderId: ops?.assignedResponderId,
      assignedResponderName: ops?.activeAssignment?.responderName,
      associatedReportCount: ops ? Math.max(ops.associatedReportIds.length, 1) : 1,
      elephantCount:
        parseHerdCountMinimum(ops?.elephantCount) ??
        parseHerdCountMinimum(snap.elephantCount),
      settlementExposures: ops?.settlementExposures ?? [],
      reportedAtIso: ops?.reportedAtIso ?? snap.updatedAt ?? "",
      updatedAtIso: ops?.updatedAtIso ?? snap.updatedAt ?? "",
      summary: ops?.summary,
      hasOperationsMatch: Boolean(ops),
      sourceKind: ops ? "merged" : "snapshot-only",
    });
  }

  for (const ops of operationsIncidents) {
    if (seenIds.has(ops.id)) continue;
    const parsed = parseCoordinatesLabel(ops.coordinatesLabel);
    merged.push({
      id: ops.id,
      code: ops.code,
      title: ops.title,
      generalLocation: ops.generalLocation,
      districtOrArea: ops.districtOrArea,
      priority: ops.priority,
      verificationStatus: ops.verificationStatus,
      operationalStatus: ops.operationalStatus,
      latitude: parsed?.latitude ?? null,
      longitude: parsed?.longitude ?? null,
      hasValidCoords: Boolean(parsed),
      coordinatesLabel: ops.coordinatesLabel,
      assignedResponderId: ops.assignedResponderId,
      assignedResponderName: ops.activeAssignment?.responderName,
      associatedReportCount: Math.max(ops.associatedReportIds.length, 1),
      elephantCount: parseHerdCountMinimum(ops.elephantCount),
      settlementExposures: ops.settlementExposures,
      reportedAtIso: ops.reportedAtIso,
      updatedAtIso: ops.updatedAtIso,
      summary: ops.summary,
      hasOperationsMatch: true,
      sourceKind: "operations-only",
    });
  }

  return merged.sort(
    (a, b) =>
      INCIDENT_PRIORITY_CONFIG[b.priority].rank -
        INCIDENT_PRIORITY_CONFIG[a.priority].rank ||
      Date.parse(b.updatedAtIso || b.reportedAtIso || "0") -
        Date.parse(a.updatedAtIso || a.reportedAtIso || "0"),
  );
}

export function buildMergedMapResponders(params: {
  snapshotResponders: readonly SnapshotResponder[];
  operationsResponders: readonly ResponderSummary[];
  realtimeLocations: Record<string, LiveResponderLocation>;
  realtimeStatuses: Record<string, LiveResponderStatus>;
  isDemoData: boolean;
  nowMs?: number;
}): MapResponderViewModel[] {
  const {
    snapshotResponders,
    operationsResponders,
    realtimeLocations,
    realtimeStatuses,
    isDemoData,
    nowMs = Date.now(),
  } = params;

  if (isDemoData) {
    return operationsResponders.map((resp) => {
      const parsed = parseCoordinatesLabel(resp.lastKnownSectorLabel);
      const age = formatTelemetryAge(resp.lastLocationUpdateIso, nowMs);
      return {
        id: resp.id,
        unitCode: resp.unitCode,
        name: resp.name,
        operationalArea: resp.operationalArea,
        availability: resp.availability,
        latitude: parsed?.latitude ?? null,
        longitude: parsed?.longitude ?? null,
        hasValidCoords: Boolean(parsed),
        lastLocationUpdateIso: resp.lastLocationUpdateIso,
        currentIncidentId: resp.currentIncidentId,
        currentIncidentCode: resp.currentIncidentCode,
        telemetryAgeLabel: age.label,
        isStale: age.isStale,
        telemetrySource: "none",
      };
    });
  }

  const opsById = new Map(operationsResponders.map((r) => [r.id, r]));
  const snapById = new Map(snapshotResponders.map((r) => [r.id, r]));
  const allIds = new Set<string>([
    ...snapshotResponders.map((r) => r.id),
    ...operationsResponders.map((r) => r.id),
    ...Object.keys(realtimeLocations),
  ]);

  const result: MapResponderViewModel[] = [];
  for (const id of allIds) {
    const snap = snapById.get(id);
    const ops = opsById.get(id);
    const liveLoc = realtimeLocations[id];
    const liveStatus = realtimeStatuses[id];

    const lat = liveLoc?.latitude ?? snap?.latitude ?? null;
    const lng = liveLoc?.longitude ?? snap?.longitude ?? null;
    const valid = isValidCoordinate(lat, lng);

    const lastUpdated =
      liveLoc?.recordedAt ??
      liveStatus?.lastSeenAt ??
      snap?.lastUpdatedAt ??
      ops?.lastLocationUpdateIso ??
      null;
    const age = formatTelemetryAge(lastUpdated, nowMs);

    const availability = liveStatus
      ? normalizeResponderAvailability(liveStatus.status)
      : ops
        ? ops.availability
        : normalizeResponderAvailability(snap?.status);

    result.push({
      id,
      unitCode: ops?.unitCode ?? snap?.unitCode ?? `U-${id.slice(0, 4).toUpperCase()}`,
      name: ops?.name ?? snap?.name ?? `Responder ${id.slice(0, 6)}`,
      operationalArea: ops?.operationalArea ?? "Division patrol",
      availability,
      latitude: valid ? lat : null,
      longitude: valid ? lng : null,
      hasValidCoords: valid,
      lastLocationUpdateIso: lastUpdated ?? undefined,
      currentIncidentId: ops?.currentIncidentId,
      currentIncidentCode: ops?.currentIncidentCode,
      telemetryAgeLabel: age.label,
      isStale: Boolean(liveLoc?.isStale) || age.isStale,
      telemetrySource: liveLoc ? "socket" : valid ? "snapshot" : "none",
    });
  }

  return result;
}

export function matchesIncidentFilters(
  incident: MapIncidentViewModel,
  filters: MapFilterState,
): boolean {
  const q = filters.query.trim().toLowerCase();
  if (q) {
    const haystack = [
      incident.id,
      incident.code,
      incident.title,
      incident.generalLocation,
      incident.districtOrArea,
      incident.assignedResponderName ?? "",
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  if (filters.priority !== "ALL" && incident.priority !== filters.priority) {
    return false;
  }
  if (
    filters.verificationStatus !== "ALL" &&
    incident.verificationStatus !== filters.verificationStatus
  ) {
    return false;
  }
  if (
    filters.operationalStatus !== "ALL" &&
    incident.operationalStatus !== filters.operationalStatus
  ) {
    return false;
  }
  if (
    filters.assignment === "ASSIGNED" &&
    !incident.assignedResponderId
  ) {
    return false;
  }
  if (
    filters.assignment === "UNASSIGNED" &&
    Boolean(incident.assignedResponderId)
  ) {
    return false;
  }
  if (
    filters.sector !== "ALL" &&
    incident.districtOrArea !== filters.sector
  ) {
    return false;
  }

  if (filters.dateWindow && filters.dateWindow !== "ALL") {
    const rawIso = incident.reportedAtIso || incident.updatedAtIso;
    const parsedMs = rawIso ? Date.parse(rawIso) : Number.NaN;
    if (Number.isNaN(parsedMs)) {
      return false;
    }
    const windowMs =
      filters.dateWindow === "LAST_24H"
        ? 24 * 60 * 60 * 1000
        : filters.dateWindow === "LAST_7D"
          ? 7 * 24 * 60 * 60 * 1000
          : 30 * 24 * 60 * 60 * 1000;
    if (Date.now() - parsedMs > windowMs) {
      return false;
    }
  }

  if (filters.minElephantCount && filters.minElephantCount !== "ALL") {
    const minThreshold = filters.minElephantCount === "5_PLUS" ? 5 : 2;
    if ((incident.elephantCount ?? 0) < minThreshold) {
      return false;
    }
  }

  return true;
}

export function filterMapIncidents(
  incidents: readonly MapIncidentViewModel[],
  filters: MapFilterState,
): MapIncidentViewModel[] {
  return incidents.filter((inc) => matchesIncidentFilters(inc, filters));
}

export function matchesResponderFilters(
  responder: MapResponderViewModel,
  filters: MapFilterState,
): boolean {
  const q = filters.query.trim().toLowerCase();
  if (q) {
    const haystack = [
      responder.unitCode,
      responder.name,
      responder.operationalArea,
      responder.currentIncidentCode ?? "",
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  if (
    filters.responderAvailability !== "ALL" &&
    responder.availability !== filters.responderAvailability
  ) {
    return false;
  }
  if (
    filters.sector !== "ALL" &&
    responder.operationalArea !== filters.sector
  ) {
    return false;
  }
  return true;
}
