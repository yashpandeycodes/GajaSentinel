import type { ResponderOperationalStatus } from '../../contracts/events.contract';
import type {
  GeoPoint,
  GeofenceRecord,
  IncidentRecord,
  ResponderRecord,
  RoadObstructionRecord,
} from '../../contracts/persistence.contract';

export interface ResponderRow {
  id: string;
  user_id: string;
  team_name: string;
  division_id: string;
  status: ResponderOperationalStatus;
  tracking_consent: boolean;
  active_duty: boolean;
  capabilities: unknown;
  active_assignment_count: number | string;
  max_workload: number | string;
  latitude: number | string | null;
  longitude: number | string | null;
  last_seen_at: Date | string | null;
  distance_meters?: number | string | null;
}

export interface IncidentRow {
  id: string;
  division_id: string;
  status: IncidentRecord['status'];
  verification_status: IncidentRecord['verificationStatus'];
  severity: IncidentRecord['severity'];
  latitude: number | string;
  longitude: number | string;
  public_latitude: number | string | null;
  public_longitude: number | string | null;
  cluster_id: string | null;
  reported_at: Date | string;
  verified_at: Date | string | null;
}

export interface GeofenceRow {
  id: string;
  name: string;
  division_id: string;
  zone_type: GeofenceRecord['zoneType'];
  fence_kind: GeofenceRecord['fenceKind'];
  center_latitude: number | string | null;
  center_longitude: number | string | null;
  radius_meters: number | string | null;
  polygon_geojson: string | null;
  is_active: boolean;
  metadata: unknown;
}

export interface RoadObstructionRow {
  id: string;
  division_id: string;
  incident_id: string | null;
  reported_by_user_id: string;
  description: string;
  severity: RoadObstructionRecord['severity'];
  latitude: number | string;
  longitude: number | string;
  radius_meters: number | string;
  is_active: boolean;
  reported_at: Date | string;
}

export const RESPONDER_BASE_SELECT = `
  SELECT
    r.id,
    r.user_id,
    r.team_name,
    r.division_id,
    r.status,
    r.tracking_consent,
    r.active_duty,
    r.capabilities,
    r.active_assignment_count,
    r.max_workload,
    ST_Y(latest_loc.location::geometry) AS latitude,
    ST_X(latest_loc.location::geometry) AS longitude,
    latest_loc.recorded_at AS last_seen_at
  FROM responders r
  LEFT JOIN LATERAL (
    SELECT rlh.location, rlh.recorded_at
    FROM responder_location_history rlh
    WHERE rlh.responder_id = r.id
    ORDER BY rlh.recorded_at DESC
    LIMIT 1
  ) latest_loc ON TRUE
`;

export const INCIDENT_BASE_SELECT = `
  SELECT
    i.id,
    i.division_id,
    i.status,
    i.verification_status,
    i.severity,
    ST_Y(i.location::geometry) AS latitude,
    ST_X(i.location::geometry) AS longitude,
    ST_Y(i.public_location::geometry) AS public_latitude,
    ST_X(i.public_location::geometry) AS public_longitude,
    i.cluster_id,
    i.reported_at,
    i.verified_at
  FROM incidents i
`;

export const GEOFENCE_BASE_COLUMNS = `
  g.id,
  g.name,
  g.division_id,
  g.zone_type,
  g.fence_kind,
  ST_Y(g.center::geometry) AS center_latitude,
  ST_X(g.center::geometry) AS center_longitude,
  g.radius_meters,
  ST_AsGeoJSON(g.polygon::geometry) AS polygon_geojson,
  g.is_active,
  g.metadata
`;

export const OBSTRUCTION_BASE_SELECT = `
  SELECT
    o.id,
    o.division_id,
    o.incident_id,
    o.reported_by_user_id,
    o.description,
    o.severity,
    ST_Y(o.location::geometry) AS latitude,
    ST_X(o.location::geometry) AS longitude,
    o.radius_meters,
    o.is_active,
    o.reported_at
  FROM road_obstructions o
`;

export function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toOptionalIsoString(value: Date | string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  return toIsoString(value);
}

export function parseCapabilities(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function parsePolygonGeoJsonRing(geojsonText: string | null): Array<[number, number]> | undefined {
  if (!geojsonText) return undefined;
  try {
    const parsed = JSON.parse(geojsonText) as {
      type?: string;
      coordinates?: unknown;
    };
    if (parsed.type !== 'Polygon' || !Array.isArray(parsed.coordinates)) {
      return undefined;
    }
    const outerRing = parsed.coordinates[0];
    if (!Array.isArray(outerRing)) return undefined;

    const ring: Array<[number, number]> = [];
    for (const coord of outerRing) {
      if (
        Array.isArray(coord) &&
        coord.length >= 2 &&
        typeof coord[0] === 'number' &&
        typeof coord[1] === 'number'
      ) {
        ring.push([coord[0], coord[1]]);
      }
    }
    return ring.length >= 3 ? ring : undefined;
  } catch {
    return undefined;
  }
}

export function mapResponderRow(row: ResponderRow): ResponderRecord {
  const location: GeoPoint | undefined =
    row.latitude !== null && row.longitude !== null
      ? { latitude: Number(row.latitude), longitude: Number(row.longitude) }
      : undefined;

  return {
    id: row.id,
    userId: row.user_id,
    teamName: row.team_name,
    divisionId: row.division_id,
    status: row.status,
    trackingConsent: Boolean(row.tracking_consent),
    activeDuty: Boolean(row.active_duty),
    capabilities: parseCapabilities(row.capabilities),
    activeAssignmentCount: Number(row.active_assignment_count),
    maxWorkload: Number(row.max_workload),
    location,
    distanceMeters:
      row.distance_meters !== null && row.distance_meters !== undefined
        ? Number(row.distance_meters)
        : undefined,
    lastSeenAt: toOptionalIsoString(row.last_seen_at),
  };
}

export function mapIncidentRow(row: IncidentRow): IncidentRecord {
  const publicLocation: GeoPoint | undefined =
    row.public_latitude !== null && row.public_longitude !== null
      ? { latitude: Number(row.public_latitude), longitude: Number(row.public_longitude) }
      : undefined;

  return {
    id: row.id,
    divisionId: row.division_id,
    status: row.status,
    verificationStatus: row.verification_status,
    severity: row.severity,
    location: {
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
    },
    publicLocation,
    clusterId: row.cluster_id ?? undefined,
    reportedAt: toIsoString(row.reported_at),
    verifiedAt: toOptionalIsoString(row.verified_at),
  };
}

export function mapGeofenceRow(row: GeofenceRow): GeofenceRecord {
  const center: GeoPoint | undefined =
    row.center_latitude !== null && row.center_longitude !== null
      ? { latitude: Number(row.center_latitude), longitude: Number(row.center_longitude) }
      : undefined;

  const metadata =
    row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : undefined;

  return {
    id: row.id,
    name: row.name,
    divisionId: row.division_id,
    zoneType: row.zone_type,
    fenceKind: row.fence_kind,
    center,
    radiusMeters: row.radius_meters !== null ? Number(row.radius_meters) : undefined,
    polygonRing: parsePolygonGeoJsonRing(row.polygon_geojson),
    isActive: Boolean(row.is_active),
    metadata,
  };
}

export function mapObstructionRow(row: RoadObstructionRow): RoadObstructionRecord {
  return {
    id: row.id,
    divisionId: row.division_id,
    incidentId: row.incident_id ?? undefined,
    reportedByUserId: row.reported_by_user_id,
    description: row.description,
    severity: row.severity,
    location: {
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
    },
    radiusMeters: Number(row.radius_meters),
    isActive: Boolean(row.is_active),
    reportedAt: toIsoString(row.reported_at),
  };
}
