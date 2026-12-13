import crypto from "node:crypto";
import { Pool } from "pg";

export interface OperationalSettingsDto {
  defaultVillageBufferMeters: number;
  gpsStaleThresholdSeconds: number;
  clusterWindowMinutes: number;
  autoAlertSeverityThreshold: "HIGH" | "CRITICAL" | "MANUAL_ONLY";
  redactCitizenCoordinates: boolean;
  requireOfficerApprovalForDispatch: boolean;
  citizenAcknowledgementRequired: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export const DEFAULT_OPERATIONAL_SETTINGS: OperationalSettingsDto = {
  defaultVillageBufferMeters: Number(process.env.GEO_DEFAULT_VILLAGE_RADIUS_METERS ?? 5000) || 5000,
  gpsStaleThresholdSeconds: Number(process.env.GPS_STALE_THRESHOLD_SECONDS ?? 90) || 90,
  clusterWindowMinutes: Number(process.env.GEO_CLUSTER_WINDOW_MINUTES ?? 120) || 120,
  autoAlertSeverityThreshold: "HIGH",
  redactCitizenCoordinates: true,
  requireOfficerApprovalForDispatch: true,
  citizenAcknowledgementRequired: true,
  updatedAt: new Date(0).toISOString(),
};

export interface AdminDivisionRecord {
  id: string;
  name: string;
  district: string;
  createdAt: string;
}

export interface AdminGeofenceRecord {
  id: string;
  name: string;
  divisionId: string;
  zoneType:
    | "village_buffer"
    | "elephant_corridor"
    | "incident_perimeter"
    | "restricted_forest"
    | "alert_zone";
  fenceKind: string;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number | null;
  polygonRing?: Array<[number, number]>;
  isActive: boolean;
  createdAt: string;
}

export interface AdminVillageRecord {
  id: string;
  name: string;
  divisionId: string;
  population: number;
  latitude: number;
  longitude: number;
  createdAt: string;
}

const globalForAdminPg = globalThis as unknown as {
  adminPgPool?: Pool;
};

function getPool(): Pool {
  if (globalForAdminPg.adminPgPool) {
    return globalForAdminPg.adminPgPool;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }
  const pool = new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  if (process.env.NODE_ENV !== "production") {
    globalForAdminPg.adminPgPool = pool;
  }
  return pool;
}

export async function getOperationalSettings(): Promise<OperationalSettingsDto> {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_operational_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const res = await pool.query<{
    value: Partial<OperationalSettingsDto>;
    updated_by: string | null;
    updated_at: Date;
  }>(
    `SELECT value, updated_by, updated_at
     FROM system_operational_settings
     WHERE key = $1
     LIMIT 1`,
    ["default"],
  );

  const row = res.rows[0];
  if (!row) {
    return {
      ...DEFAULT_OPERATIONAL_SETTINGS,
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    ...DEFAULT_OPERATIONAL_SETTINGS,
    ...row.value,
    updatedAt: row.updated_at.toISOString(),
    updatedBy: row.updated_by ?? row.value.updatedBy,
  };
}

export async function saveOperationalSettings(
  next: Omit<OperationalSettingsDto, "updatedAt" | "updatedBy">,
  updatedBy: string,
): Promise<OperationalSettingsDto> {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_operational_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const now = new Date();
  const payload = { ...next, updatedAt: now.toISOString(), updatedBy };
  await pool.query(
    `INSERT INTO system_operational_settings (key, value, updated_by, updated_at)
     VALUES ($1, $2::jsonb, $3, $4)
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_by = EXCLUDED.updated_by,
       updated_at = EXCLUDED.updated_at`,
    ["default", JSON.stringify(payload), updatedBy, now],
  );

  return payload;
}

export async function listDivisionsAndGeofences(): Promise<{
  divisions: AdminDivisionRecord[];
  geofences: AdminGeofenceRecord[];
  villages: AdminVillageRecord[];
}> {
  const pool = getPool();
  const [divRes, gfRes, villageRes] = await Promise.all([
    pool.query<{
      id: string;
      name: string;
      district: string;
      created_at: Date;
    }>(
      `SELECT id, name, district, created_at
       FROM divisions
       ORDER BY created_at DESC`,
    ),
    pool.query<{
      id: string;
      name: string;
      division_id: string;
      zone_type: AdminGeofenceRecord["zoneType"];
      fence_kind: string;
      lat: number | null;
      lng: number | null;
      radius_meters: number | null;
      geojson_text: string | null;
      is_active: boolean;
      created_at: Date;
    }>(
      `SELECT
         id,
         name,
         division_id,
         zone_type,
         fence_kind,
         CASE WHEN center IS NOT NULL THEN ST_Y(center::geometry) ELSE NULL END AS lat,
         CASE WHEN center IS NOT NULL THEN ST_X(center::geometry) ELSE NULL END AS lng,
         radius_meters,
         CASE WHEN polygon IS NOT NULL THEN ST_AsGeoJSON(polygon::geometry) ELSE NULL END AS geojson_text,
         is_active,
         created_at
       FROM geofences
       ORDER BY created_at DESC`,
    ),
    pool
      .query<{
        id: string;
        name: string;
        division_id: string;
        population: number;
        lat: number;
        lng: number;
        created_at: Date;
      }>(
        `SELECT
           id,
           name,
           division_id,
           population,
           ST_Y(center::geometry) AS lat,
           ST_X(center::geometry) AS lng,
           created_at
         FROM villages
         ORDER BY created_at DESC`,
      )
      .catch(() => ({ rows: [] })),
  ]);

  return {
    divisions: divRes.rows.map((row) => ({
      id: row.id,
      name: row.name,
      district: row.district,
      createdAt: row.created_at.toISOString(),
    })),
    geofences: gfRes.rows.map((row) => {
      let polygonRing: Array<[number, number]> | undefined;
      if (row.geojson_text) {
        try {
          const parsed = JSON.parse(row.geojson_text) as {
            type?: string;
            coordinates?: number[][][];
          };
          const ring = parsed.coordinates?.[0];
          if (Array.isArray(ring) && ring.length >= 3) {
            polygonRing = ring
              .filter(
                (pt) =>
                  Array.isArray(pt) &&
                  pt.length >= 2 &&
                  Number.isFinite(pt[0]) &&
                  Number.isFinite(pt[1]),
              )
              .map((pt) => [pt[1], pt[0]]);
          }
        } catch {
          polygonRing = undefined;
        }
      }
      return {
        id: row.id,
        name: row.name,
        divisionId: row.division_id,
        zoneType: row.zone_type,
        fenceKind: row.fence_kind,
        latitude: row.lat,
        longitude: row.lng,
        radiusMeters: row.radius_meters,
        ...(polygonRing ? { polygonRing } : {}),
        isActive: row.is_active,
        createdAt: row.created_at.toISOString(),
      };
    }),
    villages: villageRes.rows.map((row) => ({
      id: row.id,
      name: row.name,
      divisionId: row.division_id,
      population: row.population,
      latitude: row.lat,
      longitude: row.lng,
      createdAt: row.created_at.toISOString(),
    })),
  };
}

export async function upsertDivisionRecord(params: {
  id?: string;
  name: string;
  district: string;
}): Promise<AdminDivisionRecord> {
  const pool = getPool();
  const id = params.id?.trim() || params.name.trim();
  const res = await pool.query<{
    id: string;
    name: string;
    district: string;
    created_at: Date;
  }>(
    `INSERT INTO divisions (id, name, district)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       district = EXCLUDED.district
     RETURNING id, name, district, created_at`,
    [id, params.name.trim(), params.district.trim()],
  );
  const row = res.rows[0];
  return {
    id: row.id,
    name: row.name,
    district: row.district,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createCircularGeofenceRecord(params: {
  name: string;
  divisionId: string;
  district?: string;
  zoneType: AdminGeofenceRecord["zoneType"];
  latitude: number;
  longitude: number;
  radiusMeters: number;
}): Promise<AdminGeofenceRecord> {
  const pool = getPool();
  const divisionId = params.divisionId.trim();
  await pool.query(
    `INSERT INTO divisions (id, name, district)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING`,
    [divisionId, divisionId, params.district?.trim() || "Odisha"],
  );

  const geofenceId = `gf-${crypto.randomUUID().slice(0, 8)}`;
  const res = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    zone_type: AdminGeofenceRecord["zoneType"];
    fence_kind: string;
    lat: number;
    lng: number;
    radius_meters: number;
    is_active: boolean;
    created_at: Date;
  }>(
    `INSERT INTO geofences (
       id, name, division_id, zone_type, fence_kind, center, radius_meters, is_active
     ) VALUES (
       $1, $2, $3, $4, 'circle',
       ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography,
       $7, TRUE
     )
     RETURNING
       id, name, division_id, zone_type, fence_kind,
       ST_Y(center::geometry) AS lat,
       ST_X(center::geometry) AS lng,
       radius_meters, is_active, created_at`,
    [
      geofenceId,
      params.name.trim(),
      divisionId,
      params.zoneType,
      params.longitude,
      params.latitude,
      params.radiusMeters,
    ],
  );

  const row = res.rows[0];
  return {
    id: row.id,
    name: row.name,
    divisionId: row.division_id,
    zoneType: row.zone_type,
    fenceKind: row.fence_kind,
    latitude: row.lat,
    longitude: row.lng,
    radiusMeters: row.radius_meters,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
  };
}

export async function toggleGeofenceActiveRecord(
  geofenceId: string,
  isActive: boolean,
): Promise<AdminGeofenceRecord | null> {
  const pool = getPool();
  const res = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    zone_type: AdminGeofenceRecord["zoneType"];
    fence_kind: string;
    lat: number | null;
    lng: number | null;
    radius_meters: number | null;
    is_active: boolean;
    created_at: Date;
  }>(
    `UPDATE geofences
     SET is_active = $2, updated_at = NOW()
     WHERE id = $1
     RETURNING
       id, name, division_id, zone_type, fence_kind,
       CASE WHEN center IS NOT NULL THEN ST_Y(center::geometry) ELSE NULL END AS lat,
       CASE WHEN center IS NOT NULL THEN ST_X(center::geometry) ELSE NULL END AS lng,
       radius_meters, is_active, created_at`,
    [geofenceId, isActive],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    divisionId: row.division_id,
    zoneType: row.zone_type,
    fenceKind: row.fence_kind,
    latitude: row.lat,
    longitude: row.lng,
    radiusMeters: row.radius_meters,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createPolygonGeofenceRecord(params: {
  name: string;
  divisionId: string;
  district?: string;
  zoneType: AdminGeofenceRecord["zoneType"];
  polygonRing: Array<[number, number]>;
}): Promise<AdminGeofenceRecord> {
  const pool = getPool();
  const divisionId = params.divisionId.trim();
  await pool.query(
    `INSERT INTO divisions (id, name, district)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING`,
    [divisionId, divisionId, params.district?.trim() || "Odisha"],
  );

  const ring = [...params.polygonRing];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    ring.push(first);
  }
  const wktCoords = ring.map(([lat, lng]) => `${lng} ${lat}`).join(", ");
  const wkt = `SRID=4326;POLYGON((${wktCoords}))`;
  const geofenceId = `gf-poly-${crypto.randomUUID().slice(0, 8)}`;

  const res = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    zone_type: AdminGeofenceRecord["zoneType"];
    fence_kind: string;
    lat: number | null;
    lng: number | null;
    is_active: boolean;
    created_at: Date;
  }>(
    `INSERT INTO geofences (
       id, name, division_id, zone_type, fence_kind, polygon, is_active
     ) VALUES (
       $1, $2, $3, $4, 'polygon', ST_GeogFromText($5), TRUE
     )
     RETURNING
       id, name, division_id, zone_type, fence_kind,
       ST_Y(ST_Centroid(polygon::geometry)) AS lat,
       ST_X(ST_Centroid(polygon::geometry)) AS lng,
       is_active, created_at`,
    [geofenceId, params.name.trim(), divisionId, params.zoneType, wkt],
  );

  const row = res.rows[0];
  return {
    id: row.id,
    name: row.name,
    divisionId: row.division_id,
    zoneType: row.zone_type,
    fenceKind: row.fence_kind,
    latitude: row.lat,
    longitude: row.lng,
    radiusMeters: null,
    polygonRing: ring,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
  };
}

export async function upsertVillageRecord(params: {
  id?: string;
  name: string;
  divisionId: string;
  district?: string;
  population: number;
  latitude: number;
  longitude: number;
}): Promise<AdminVillageRecord> {
  const pool = getPool();
  const divisionId = params.divisionId.trim();
  await pool.query(
    `INSERT INTO divisions (id, name, district)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING`,
    [divisionId, divisionId, params.district?.trim() || "Odisha"],
  );

  const villageId = params.id?.trim() || `vil-${crypto.randomUUID().slice(0, 8)}`;
  const res = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    population: number;
    lat: number;
    lng: number;
    created_at: Date;
  }>(
    `INSERT INTO villages (id, name, division_id, population, center)
     VALUES (
       $1, $2, $3, $4,
       ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography
     )
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       division_id = EXCLUDED.division_id,
       population = EXCLUDED.population,
       center = EXCLUDED.center
     RETURNING
       id, name, division_id, population,
       ST_Y(center::geometry) AS lat,
       ST_X(center::geometry) AS lng,
       created_at`,
    [
      villageId,
      params.name.trim(),
      divisionId,
      Math.max(0, Math.round(params.population)),
      params.longitude,
      params.latitude,
    ],
  );

  const row = res.rows[0];
  return {
    id: row.id,
    name: row.name,
    divisionId: row.division_id,
    population: row.population,
    latitude: row.lat,
    longitude: row.lng,
    createdAt: row.created_at.toISOString(),
  };
}

export async function deleteVillageRecord(villageId: string): Promise<boolean> {
  const pool = getPool();
  const res = await pool.query(`DELETE FROM villages WHERE id = $1`, [villageId]);
  return (res.rowCount ?? 0) > 0;
}
