import {
  isValidCoordinate,
  parseCoordinatesLabel,
  type GeoCoordinate,
  type GeoSnapshotPayload,
  type SelectedMapEntity,
} from "@/lib/geo/live-map-utils";
import type { Incident, ResponderSummary } from "@/types";

export type OperationalAreaKind =
  | "DIVISION"
  | "GEOFENCE"
  | "VILLAGE"
  | "RESPONDER_SECTOR";

export interface AdminDirectoryUserRef {
  id: string;
  name: string;
  role: string;
  isActive: boolean;
  responderProfile?: {
    id: string;
    division?: string | null;
    designation?: string | null;
    status: string;
  } | null;
}

export interface OperationalAreaRecord {
  id: string;
  name: string;
  areaType: OperationalAreaKind;
  division: string;
  sectorLabel: string;
  assignedUnits: readonly string[];
  statusLabel: string;
  incidentCount: number | null;
  population?: number;
  distanceMeters?: number;
  fenceKind?: "circle" | "polygon";
  radiusMeters?: number;
  center: GeoCoordinate | null;
  updatedAt?: string;
  linkedEntity: SelectedMapEntity;
}

export interface AreaFilterState {
  query: string;
  areaType: "ALL" | OperationalAreaKind;
  division: string;
}

export const DEFAULT_AREA_FILTERS: AreaFilterState = {
  query: "",
  areaType: "ALL",
  division: "ALL",
};

export const AREA_KIND_LABELS: Record<OperationalAreaKind, string> = {
  DIVISION: "Division",
  GEOFENCE: "Geofence zone",
  VILLAGE: "Village / settlement",
  RESPONDER_SECTOR: "Responder sector",
};

export function buildOperationalAreaDirectory(params: {
  snapshot: GeoSnapshotPayload | null;
  adminUsers: readonly AdminDirectoryUserRef[];
  demoResponders?: readonly ResponderSummary[];
  demoIncidents?: readonly Incident[];
  isDemoData: boolean;
}): OperationalAreaRecord[] {
  const { snapshot, adminUsers, demoResponders = [], demoIncidents = [], isDemoData } =
    params;

  if (isDemoData) {
    const sectorMap = new Map<string, OperationalAreaRecord>();

    for (const resp of demoResponders) {
      const sectorName = resp.operationalArea || "Sample Sector";
      const existing = sectorMap.get(sectorName);
      const unitLabel = `${resp.unitCode} (${resp.availability})`;
      if (existing) {
        sectorMap.set(sectorName, {
          ...existing,
          assignedUnits: [...existing.assignedUnits, unitLabel],
        });
      } else {
        sectorMap.set(sectorName, {
          id: `demo-sector-${sectorName.toLowerCase().replace(/\s+/g, "-")}`,
          name: sectorName,
          areaType: "RESPONDER_SECTOR",
          division: "Odisha Demo Sector Preview",
          sectorLabel: resp.lastKnownSectorLabel ?? "Sector patrol unit",
          assignedUnits: [unitLabel],
          statusLabel: "Demo sample coverage",
          incidentCount: 0,
          center: null,
          updatedAt: resp.lastLocationUpdateIso,
          linkedEntity: { kind: "responder", id: resp.id },
        });
      }
    }

    for (const inc of demoIncidents) {
      const sectorName = inc.districtOrArea || inc.generalLocation;
      const parsed = parseCoordinatesLabel(inc.coordinatesLabel);
      const existing = sectorMap.get(sectorName);
      if (existing) {
        sectorMap.set(sectorName, {
          ...existing,
          incidentCount: (existing.incidentCount ?? 0) + 1,
          center: existing.center ?? parsed,
        });
      } else {
        sectorMap.set(sectorName, {
          id: `demo-sector-${sectorName.toLowerCase().replace(/\s+/g, "-")}`,
          name: sectorName,
          areaType: "RESPONDER_SECTOR",
          division: "Odisha Demo Sector Preview",
          sectorLabel: inc.generalLocation,
          assignedUnits: inc.activeAssignment?.unitCode
            ? [inc.activeAssignment.unitCode]
            : [],
          statusLabel: "Demo incident sector",
          incidentCount: 1,
          center: parsed,
          updatedAt: inc.updatedAtIso,
          linkedEntity: { kind: "incident", id: inc.id },
        });
      }
    }

    return [...sectorMap.values()];
  }

  const records: OperationalAreaRecord[] = [];
  const primaryDivision = snapshot?.divisionId ?? "Odisha Forest Division";

  // 1. Primary Division Record (only when snapshot exists)
  if (snapshot) {
    const responderNames = snapshot.responders.map(
      (r) => r.unitCode || r.name || r.id.slice(0, 6),
    );
    records.push({
      id: `division-${primaryDivision}`,
      name: primaryDivision,
      areaType: "DIVISION",
      division: primaryDivision,
      sectorLabel: snapshot.realtimeConnected
        ? "PostGIS + Socket.IO division room"
        : "PostgreSQL snapshot division",
      assignedUnits: responderNames,
      statusLabel: snapshot.realtimeConnected ? "Realtime active" : "Snapshot active",
      incidentCount: snapshot.incidents.length,
      center: null,
      updatedAt: snapshot.timestamp,
      linkedEntity: null,
    });
  }

  // 2. Provisioned Responder Divisions from Admin Directory
  const adminDivisions = new Map<
    string,
    { units: string[]; activeCount: number; responderId?: string }
  >();
  for (const user of adminUsers) {
    const prof = user.responderProfile;
    if (!prof) continue;
    const divName = prof.division?.trim() || "Unassigned division";
    const entry = adminDivisions.get(divName) ?? {
      units: [],
      activeCount: 0,
      responderId: prof.id,
    };
    entry.units.push(
      `${prof.designation?.trim() || user.name} (${prof.status})`,
    );
    if (user.isActive) entry.activeCount += 1;
    adminDivisions.set(divName, entry);
  }

  for (const [divName, meta] of adminDivisions.entries()) {
    records.push({
      id: `responder-sector-${divName}`,
      name: divName,
      areaType: "RESPONDER_SECTOR",
      division: divName,
      sectorLabel: `${meta.activeCount} active responder unit${meta.activeCount === 1 ? "" : "s"}`,
      assignedUnits: meta.units,
      statusLabel: `${meta.units.length} provisioned`,
      incidentCount:
        divName === primaryDivision && snapshot ? snapshot.incidents.length : null,
      center: null,
      linkedEntity: meta.responderId
        ? { kind: "responder", id: meta.responderId }
        : null,
    });
  }

  // 3. PostGIS Geofences from Member 3 Snapshot
  for (const fence of snapshot?.geofences ?? []) {
    const validCenter =
      fence.center &&
      isValidCoordinate(fence.center.latitude, fence.center.longitude)
        ? fence.center
        : null;
    records.push({
      id: `geofence-${fence.id}`,
      name: fence.name,
      areaType: "GEOFENCE",
      division: fence.divisionId ?? primaryDivision,
      sectorLabel: fence.zoneType,
      assignedUnits: [],
      statusLabel:
        fence.fenceKind === "polygon" ? "Polygon geofence" : "Circular buffer",
      incidentCount: null,
      fenceKind: fence.fenceKind,
      radiusMeters: fence.radiusMeters,
      center: validCenter,
      updatedAt: snapshot?.timestamp,
      linkedEntity: null,
    });
  }

  // 4. Mapped Villages & Settlements from Member 3 Snapshot
  for (const village of snapshot?.villages ?? []) {
    const validCenter = isValidCoordinate(
      village.center?.latitude,
      village.center?.longitude,
    )
      ? village.center
      : null;
    records.push({
      id: `village-${village.id}`,
      name: village.name,
      areaType: "VILLAGE",
      division: village.divisionId ?? primaryDivision,
      sectorLabel: "Mapped settlement buffer",
      assignedUnits: [],
      statusLabel:
        typeof village.distanceMeters === "number"
          ? `${(village.distanceMeters / 1000).toFixed(1)} km ref`
          : "Mapped settlement",
      incidentCount: null,
      population: village.population,
      distanceMeters: village.distanceMeters,
      center: validCenter,
      updatedAt: snapshot?.timestamp,
      linkedEntity: { kind: "village", id: village.id },
    });
  }

  return records;
}

export function filterOperationalAreas(
  records: readonly OperationalAreaRecord[],
  filters: AreaFilterState,
): OperationalAreaRecord[] {
  const q = filters.query.trim().toLowerCase();
  return records.filter((rec) => {
    if (filters.areaType !== "ALL" && rec.areaType !== filters.areaType) {
      return false;
    }
    if (filters.division !== "ALL" && rec.division !== filters.division) {
      return false;
    }
    if (q) {
      const haystack = [
        rec.name,
        rec.division,
        rec.sectorLabel,
        rec.statusLabel,
        ...rec.assignedUnits,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}
