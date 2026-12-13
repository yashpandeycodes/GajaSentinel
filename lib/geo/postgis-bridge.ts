import { Pool } from "pg";

const globalForGeoBridge = globalThis as unknown as {
  geoBridgePool?: Pool;
};

function getGeoPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;
  if (globalForGeoBridge.geoBridgePool) {
    return globalForGeoBridge.geoBridgePool;
  }
  const pool = new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  if (process.env.NODE_ENV !== "production") {
    globalForGeoBridge.geoBridgePool = pool;
  }
  return pool;
}

export interface SpatialReverseLookupResult {
  latitude: number;
  longitude: number;
  village: string | null;
  villageDistanceMeters: number | null;
  district: string | null;
  forestDivision: string;
  matchedGeofence: string | null;
  displayLabel: string;
  source: "postgis+nominatim" | "postgis" | "nominatim" | "fallback";
  identifiedAtIso: string;
}

function inferOdishaDivisionAndDistrict(lat: number, lng: number): {
  division: string;
  district: string;
} {
  if (lat >= 21.35 && lng >= 85.85) {
    return { division: "Similipal Forest Division", district: "Mayurbhanj" };
  }
  if (lat >= 20.4 && lat <= 20.9 && lng >= 84.5 && lng <= 85.2) {
    return { division: "Satkosia Wildlife Division", district: "Angul" };
  }
  if (lat >= 20.2 && lat <= 20.5 && lng >= 85.65 && lng <= 85.95) {
    return { division: "Chandaka Wildlife Division", district: "Khordha" };
  }
  if (lat >= 20.6 && lat <= 21.3 && lng >= 85.1 && lng <= 85.75) {
    return { division: "Dhenkanal Forest Division", district: "Dhenkanal" };
  }
  if (lat >= 21.4 && lng < 84.5) {
    return { division: "Sambalpur Forest Division", district: "Sambalpur" };
  }
  return { division: "Odisha Forest Division", district: "Odisha" };
}

/**
 * Direct Supabase PostGIS spatial snapshot reader used when Member 3's standalone
 * Socket.IO server is offline or cold-starting.
 */
export async function queryDirectPostgisSnapshot(divisionId: string): Promise<{
  geofences: Array<{
    id: string;
    name: string;
    divisionId: string;
    zoneType: string;
    fenceKind: "circle" | "polygon";
    center?: { latitude: number; longitude: number };
    radiusMeters?: number;
  }>;
  villages: Array<{
    id: string;
    name: string;
    divisionId: string;
    population: number;
    center: { latitude: number; longitude: number };
  }>;
  clusters: Array<{
    id: string;
    divisionId: string;
    centroid: { latitude: number; longitude: number };
    radiusMeters: number;
    incidentCount: number;
    verifiedCount: number;
    status: "advisory" | "corroborated" | "resolved";
    incidentIds: string[];
  }>;
}> {
  const pool = getGeoPool();
  if (!pool) {
    return { geofences: [], villages: [], clusters: [] };
  }

  try {
    const [gfRes, vRes, clRes] = await Promise.all([
      pool.query<{
        id: string;
        name: string;
        division_id: string;
        zone_type: string;
        fence_kind: "circle" | "polygon";
        lat: number | null;
        lng: number | null;
        radius_meters: number | null;
      }>(
        `SELECT
           id,
           name,
           division_id,
           zone_type,
           fence_kind,
           CASE WHEN center IS NOT NULL THEN ST_Y(center::geometry) ELSE NULL END AS lat,
           CASE WHEN center IS NOT NULL THEN ST_X(center::geometry) ELSE NULL END AS lng,
           radius_meters
         FROM geofences
         WHERE is_active = TRUE AND ($1 = 'Odisha Forest Division' OR division_id = $1)
         ORDER BY created_at DESC
         LIMIT 100`,
        [divisionId],
      ),
      pool.query<{
        id: string;
        name: string;
        division_id: string;
        population: number;
        lat: number;
        lng: number;
      }>(
        `SELECT
           id,
           name,
           division_id,
           population,
           ST_Y(center::geometry) AS lat,
           ST_X(center::geometry) AS lng
         FROM villages
         WHERE $1 = 'Odisha Forest Division' OR division_id = $1
         LIMIT 100`,
        [divisionId],
      ),
      pool.query<{
        id: string;
        division_id: string;
        lat: number;
        lng: number;
        radius_meters: number;
        incident_count: number;
        verified_count: number;
        status: "advisory" | "corroborated" | "resolved";
      }>(
        `SELECT
           id,
           division_id,
           ST_Y(centroid::geometry) AS lat,
           ST_X(centroid::geometry) AS lng,
           radius_meters,
           incident_count,
           verified_count,
           status
         FROM incident_clusters
         WHERE ($1 = 'Odisha Forest Division' OR division_id = $1)
           AND status <> 'resolved'
         ORDER BY updated_at DESC
         LIMIT 50`,
        [divisionId],
      ),
    ]);

    return {
      geofences: gfRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        divisionId: r.division_id,
        zoneType: r.zone_type,
        fenceKind: r.fence_kind,
        ...(r.lat !== null && r.lng !== null
          ? { center: { latitude: Number(r.lat), longitude: Number(r.lng) } }
          : {}),
        ...(r.radius_meters !== null
          ? { radiusMeters: Number(r.radius_meters) }
          : {}),
      })),
      villages: vRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        divisionId: r.division_id,
        population: Number(r.population),
        center: { latitude: Number(r.lat), longitude: Number(r.lng) },
      })),
      clusters: clRes.rows.map((r) => ({
        id: r.id,
        divisionId: r.division_id,
        centroid: { latitude: Number(r.lat), longitude: Number(r.lng) },
        radiusMeters: Number(r.radius_meters),
        incidentCount: Number(r.incident_count),
        verifiedCount: Number(r.verified_count),
        status: r.status,
        incidentIds: [],
      })),
    };
  } catch {
    return { geofences: [], villages: [], clusters: [] };
  }
}

/**
 * Identifies nearest village, district, active geofence, and forest division for
 * a WGS84 point using Member 3's PostGIS tables + Nominatim reverse geocoding.
 */
export async function reverseIdentifyLocation(
  latitude: number,
  longitude: number,
): Promise<SpatialReverseLookupResult> {
  const pool = getGeoPool();
  const heuristic = inferOdishaDivisionAndDistrict(latitude, longitude);

  let postgisVillage: { name: string; divisionId: string; distanceMeters: number } | null =
    null;
  let postgisDivision: { name: string; district: string } | null = null;
  let matchedGeofence: string | null = null;

  if (pool) {
    try {
      const [villageRes, divRes, gfRes] = await Promise.all([
        pool.query<{ name: string; division_id: string; dist_m: number }>(
          `SELECT
             name,
             division_id,
             ST_Distance(center, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS dist_m
           FROM villages
           WHERE ST_DWithin(center, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 35000)
           ORDER BY dist_m ASC
           LIMIT 1`,
          [longitude, latitude],
        ),
        pool.query<{ name: string; district: string }>(
          `SELECT name, district
           FROM divisions
           WHERE boundary IS NOT NULL
             AND ST_Covers(boundary, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)
           LIMIT 1`,
          [longitude, latitude],
        ),
        pool.query<{ name: string; division_id: string }>(
          `SELECT name, division_id
           FROM geofences
           WHERE is_active = TRUE
             AND (
               (fence_kind = 'circle' AND center IS NOT NULL AND ST_DWithin(center, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, COALESCE(radius_meters, 5000)))
               OR
               (fence_kind = 'polygon' AND polygon IS NOT NULL AND ST_Covers(polygon, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography))
             )
           LIMIT 1`,
          [longitude, latitude],
        ),
      ]);

      const vRow = villageRes.rows[0];
      if (vRow) {
        postgisVillage = {
          name: vRow.name,
          divisionId: vRow.division_id,
          distanceMeters: Math.round(Number(vRow.dist_m)),
        };
      }
      if (divRes.rows[0]) {
        postgisDivision = divRes.rows[0];
      }
      if (gfRes.rows[0]) {
        matchedGeofence = gfRes.rows[0].name;
        if (!postgisDivision) {
          const gfDiv = await pool.query<{ name: string; district: string }>(
            `SELECT name, district FROM divisions WHERE id = $1 LIMIT 1`,
            [gfRes.rows[0].division_id],
          );
          if (gfDiv.rows[0]) {
            postgisDivision = gfDiv.rows[0];
          }
        }
      }
    } catch {
      // PostGIS optional if tables or extension unavailable
    }
  }

  let nomVillage: string | null = null;
  let nomDistrict: string | null = null;
  let nomDisplay: string | null = null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        latitude,
      )}&lon=${encodeURIComponent(longitude)}&zoom=14&addressdetails=1`,
      {
        headers: {
          "User-Agent": "GajaSentinel/1.0 (wildlife-conflict-coordination)",
          Accept: "application/json",
        },
        signal: controller.signal,
      },
    );
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        display_name?: string;
        address?: Record<string, string | undefined>;
      } | null;
      const addr = json?.address;
      if (addr) {
        nomVillage =
          addr.village ||
          addr.hamlet ||
          addr.town ||
          addr.suburb ||
          addr.locality ||
          addr.city ||
          addr.road ||
          null;
        nomDistrict =
          addr.state_district || addr.county || addr.district || addr.city || null;
      }
      if (json?.display_name) {
        nomDisplay = json.display_name;
      }
    }
  } catch {
    // External reverse geocoder unreachable or timed out
  } finally {
    clearTimeout(timer);
  }

  const village = postgisVillage?.name ?? nomVillage;
  const district =
    (postgisDivision?.district && postgisDivision.district !== "Odisha"
      ? postgisDivision.district
      : null) ??
    nomDistrict ??
    postgisDivision?.district ??
    heuristic.district;
  const forestDivision =
    postgisDivision?.name ?? postgisVillage?.divisionId ?? heuristic.division;

  const hasPostgis = Boolean(postgisVillage || postgisDivision || matchedGeofence);
  const hasNom = Boolean(nomVillage || nomDistrict || nomDisplay);
  const source: SpatialReverseLookupResult["source"] =
    hasPostgis && hasNom
      ? "postgis+nominatim"
      : hasPostgis
        ? "postgis"
        : hasNom
          ? "nominatim"
          : "fallback";

  const displayLabel =
    [village, district].filter(Boolean).join(", ") ||
    nomDisplay ||
    `${latitude.toFixed(4)}° N, ${longitude.toFixed(4)}° E`;

  return {
    latitude,
    longitude,
    village,
    villageDistanceMeters: postgisVillage?.distanceMeters ?? null,
    district,
    forestDivision,
    matchedGeofence,
    displayLabel,
    source,
    identifiedAtIso: new Date().toISOString(),
  };
}
