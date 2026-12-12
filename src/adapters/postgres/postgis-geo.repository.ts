import type {
  GeoPoint,
  GeofenceEvaluationHit,
  GeofenceRecord,
  GeospatialRepositoryPort,
  IncidentRecord,
  ResponderRecord,
  RoadObstructionRecord,
  VillageRecord,
} from '../../contracts/persistence.contract';
import {
  DEFAULT_PUBLIC_FUZZ_RADIUS_METERS,
  fuzzLocationForCitizen,
} from '../../geo/privacy-fuzzing';
import type { PgClientManager } from './pg-client';
import {
  GEOFENCE_BASE_COLUMNS,
  INCIDENT_BASE_SELECT,
  OBSTRUCTION_BASE_SELECT,
  RESPONDER_BASE_SELECT,
  type GeofenceRow,
  type IncidentRow,
  type ResponderRow,
  type RoadObstructionRow,
  mapGeofenceRow,
  mapIncidentRow,
  mapObstructionRow,
  mapResponderRow,
} from './row-mappers';

interface VillageRow {
  id: string;
  name: string;
  division_id: string;
  population: number | string;
  latitude: number | string;
  longitude: number | string;
  distance_meters: number | string;
}

interface GeofenceEvalRow extends GeofenceRow {
  is_inside: boolean;
  distance_meters: number | string;
}

function assertValidGeoPoint(point: GeoPoint, label: string): void {
  if (
    !Number.isFinite(point.latitude) ||
    !Number.isFinite(point.longitude) ||
    point.latitude < -90 ||
    point.latitude > 90 ||
    point.longitude < -180 ||
    point.longitude > 180
  ) {
    throw new Error(`Invalid WGS84 ${label} coordinates: (${point.latitude}, ${point.longitude})`);
  }
}

/**
 * Normalizes a polygon ring of [longitude, latitude] pairs into a closed GeoJSON Polygon string
 * suitable for PostGIS ST_GeomFromGeoJSON / GEOGRAPHY(Polygon, 4326).
 */
export function buildClosedPolygonGeoJson(polygonRing: Array<[number, number]>): string {
  if (polygonRing.length < 3) {
    throw new Error('Polygon ring must contain at least 3 vertices.');
  }

  const normalized: Array<[number, number]> = polygonRing.map(([lng, lat], idx) => {
    if (
      !Number.isFinite(lng) ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new Error(`Invalid polygon coordinate at index ${idx}: [${lng}, ${lat}]`);
    }
    return [lng, lat];
  });

  const first = normalized[0];
  const last = normalized[normalized.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    normalized.push([first[0], first[1]]);
  }

  return JSON.stringify({
    type: 'Polygon',
    coordinates: [normalized],
  });
}

export interface PostGisGeospatialRepositoryOptions {
  publicFuzzRadiusMeters?: number;
}

/**
 * PostGIS spatial query repository using strictly parameterized SQL,
 * WGS84 SRID 4326, and GEOGRAPHY types for meter-accurate geodesic calculations.
 */
export class PostGisGeospatialRepository implements GeospatialRepositoryPort {
  private readonly publicFuzzRadiusMeters: number;

  constructor(
    private readonly pg: PgClientManager,
    options: PostGisGeospatialRepositoryOptions = {},
  ) {
    this.publicFuzzRadiusMeters = Math.max(
      0,
      options.publicFuzzRadiusMeters ?? DEFAULT_PUBLIC_FUZZ_RADIUS_METERS,
    );
  }

  async calculateDistanceMeters(a: GeoPoint, b: GeoPoint): Promise<number> {
    assertValidGeoPoint(a, 'origin');
    assertValidGeoPoint(b, 'destination');

    const result = await this.pg.query<{ distance_meters: number | string }>(
      `SELECT ST_Distance(
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography
       ) AS distance_meters`,
      [a.longitude, a.latitude, b.longitude, b.latitude],
    );

    return Number(result.rows[0]?.distance_meters ?? 0);
  }

  async findNearbyVillages(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    limit?: number;
  }): Promise<VillageRecord[]> {
    assertValidGeoPoint(params.point, 'center');

    const values: unknown[] = [params.point.longitude, params.point.latitude, params.radiusMeters];
    const conditions = [
      'ST_DWithin(v.center, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
    ];

    if (params.divisionId !== undefined) {
      values.push(params.divisionId);
      conditions.push(`v.division_id = $${values.length}`);
    }

    let limitClause = '';
    if (params.limit !== undefined && params.limit > 0) {
      values.push(params.limit);
      limitClause = `LIMIT $${values.length}`;
    }

    const sql = `
      SELECT
        v.id,
        v.name,
        v.division_id,
        v.population,
        ST_Y(v.center::geometry) AS latitude,
        ST_X(v.center::geometry) AS longitude,
        ST_Distance(v.center, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distance_meters
      FROM villages v
      WHERE ${conditions.join(' AND ')}
      ORDER BY distance_meters ASC
      ${limitClause}
    `;

    const result = await this.pg.query<VillageRow>(sql, values);
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      divisionId: row.division_id,
      population: Number(row.population),
      center: {
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
      },
      distanceMeters: Number(row.distance_meters),
    }));
  }

  async findNearbyResponders(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    onlyAvailable?: boolean;
    limit?: number;
  }): Promise<ResponderRecord[]> {
    assertValidGeoPoint(params.point, 'center');

    const values: unknown[] = [params.point.longitude, params.point.latitude, params.radiusMeters];
    const conditions = [
      'latest_loc.location IS NOT NULL',
      'ST_DWithin(latest_loc.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
    ];

    if (params.divisionId !== undefined) {
      values.push(params.divisionId);
      conditions.push(`r.division_id = $${values.length}`);
    }

    if (params.onlyAvailable) {
      conditions.push(`r.status = 'available'`);
    }

    let limitClause = '';
    if (params.limit !== undefined && params.limit > 0) {
      values.push(params.limit);
      limitClause = `LIMIT $${values.length}`;
    }

    const sql = `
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
        latest_loc.recorded_at AS last_seen_at,
        ST_Distance(
          latest_loc.location,
          ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
        ) AS distance_meters
      FROM responders r
      INNER JOIN LATERAL (
        SELECT rlh.location, rlh.recorded_at
        FROM responder_location_history rlh
        WHERE rlh.responder_id = r.id
        ORDER BY rlh.recorded_at DESC
        LIMIT 1
      ) latest_loc ON TRUE
      WHERE ${conditions.join(' AND ')}
      ORDER BY distance_meters ASC
      ${limitClause}
    `;

    const result = await this.pg.query<ResponderRow>(sql, values);
    return result.rows.map(mapResponderRow);
  }

  async findIncidentsInRadius(params: {
    point: GeoPoint;
    radiusMeters: number;
    divisionId?: string;
    statuses?: IncidentRecord['status'][];
    sinceIso?: string;
  }): Promise<IncidentRecord[]> {
    assertValidGeoPoint(params.point, 'center');

    if (params.statuses && params.statuses.length === 0) {
      return [];
    }

    const values: unknown[] = [params.point.longitude, params.point.latitude, params.radiusMeters];
    const conditions = [
      'ST_DWithin(i.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
    ];

    if (params.divisionId !== undefined) {
      values.push(params.divisionId);
      conditions.push(`i.division_id = $${values.length}`);
    }

    if (params.statuses && params.statuses.length > 0) {
      values.push(params.statuses);
      conditions.push(`i.status = ANY($${values.length}::text[])`);
    }

    if (params.sinceIso !== undefined) {
      values.push(params.sinceIso);
      conditions.push(`i.reported_at >= $${values.length}::timestamptz`);
    }

    const sql = `
      ${INCIDENT_BASE_SELECT}
      WHERE ${conditions.join(' AND ')}
      ORDER BY
        ST_Distance(i.location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) ASC,
        i.reported_at DESC
    `;

    const result = await this.pg.query<IncidentRow>(sql, values);
    return result.rows.map(mapIncidentRow);
  }

  async isPointInPolygon(point: GeoPoint, polygonRing: Array<[number, number]>): Promise<boolean> {
    assertValidGeoPoint(point, 'point');
    if (polygonRing.length < 3) {
      return false;
    }

    const geoJson = buildClosedPolygonGeoJson(polygonRing);
    const result = await this.pg.query<{ is_inside: boolean }>(
      `SELECT ST_Covers(
         ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)::geography,
         ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography
       ) AS is_inside`,
      [geoJson, point.longitude, point.latitude],
    );

    return Boolean(result.rows[0]?.is_inside);
  }

  async evaluateActiveGeofences(params: {
    point: GeoPoint;
    divisionId: string;
  }): Promise<GeofenceEvaluationHit[]> {
    assertValidGeoPoint(params.point, 'point');

    const sql = `
      SELECT
        ${GEOFENCE_BASE_COLUMNS},
        CASE
          WHEN g.fence_kind = 'circle' THEN
            ST_DWithin(
              g.center,
              ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
              g.radius_meters
            )
          WHEN g.fence_kind = 'polygon' THEN
            ST_Covers(
              g.polygon,
              ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
            )
          ELSE FALSE
        END AS is_inside,
        CASE
          WHEN g.fence_kind = 'circle' THEN
            ST_Distance(
              g.center,
              ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
            )
          WHEN g.fence_kind = 'polygon' THEN
            CASE
              WHEN ST_Covers(
                g.polygon,
                ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
              ) THEN 0
              ELSE ST_Distance(
                g.polygon,
                ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
              )
            END
          ELSE 0
        END AS distance_meters
      FROM geofences g
      WHERE g.division_id = $3
        AND g.is_active = TRUE
      ORDER BY g.id ASC
    `;

    const result = await this.pg.query<GeofenceEvalRow>(sql, [
      params.point.longitude,
      params.point.latitude,
      params.divisionId,
    ]);

    return result.rows.map((row) => ({
      geofence: mapGeofenceRow(row),
      isInside: Boolean(row.is_inside),
      distanceMeters: Number(row.distance_meters),
    }));
  }

  async upsertGeofence(geofence: GeofenceRecord): Promise<GeofenceRecord> {
    let centerLng: number | null = null;
    let centerLat: number | null = null;
    let radiusMeters: number | null = null;
    let polygonGeoJson: string | null = null;

    if (geofence.fenceKind === 'circle') {
      if (!geofence.center || !geofence.radiusMeters || geofence.radiusMeters <= 0) {
        throw new Error('Circle geofence requires valid center and positive radiusMeters.');
      }
      assertValidGeoPoint(geofence.center, 'geofence center');
      centerLng = geofence.center.longitude;
      centerLat = geofence.center.latitude;
      radiusMeters = geofence.radiusMeters;
    } else if (geofence.fenceKind === 'polygon') {
      if (!geofence.polygonRing || geofence.polygonRing.length < 3) {
        throw new Error('Polygon geofence requires a polygonRing with at least 3 vertices.');
      }
      polygonGeoJson = buildClosedPolygonGeoJson(geofence.polygonRing);
      if (geofence.center) {
        assertValidGeoPoint(geofence.center, 'geofence center');
        centerLng = geofence.center.longitude;
        centerLat = geofence.center.latitude;
      }
    }

    const sql = `
      INSERT INTO geofences (
        id,
        name,
        division_id,
        zone_type,
        fence_kind,
        center,
        radius_meters,
        polygon,
        is_active,
        metadata
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        CASE
          WHEN $6::double precision IS NOT NULL AND $7::double precision IS NOT NULL
          THEN ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography
          ELSE NULL
        END,
        $8,
        CASE
          WHEN $9::text IS NOT NULL
          THEN ST_SetSRID(ST_GeomFromGeoJSON($9), 4326)::geography
          ELSE NULL
        END,
        $10,
        $11::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        division_id = EXCLUDED.division_id,
        zone_type = EXCLUDED.zone_type,
        fence_kind = EXCLUDED.fence_kind,
        center = EXCLUDED.center,
        radius_meters = EXCLUDED.radius_meters,
        polygon = EXCLUDED.polygon,
        is_active = EXCLUDED.is_active,
        metadata = EXCLUDED.metadata,
        updated_at = NOW()
      RETURNING
        id,
        name,
        division_id,
        zone_type,
        fence_kind,
        ST_Y(center::geometry) AS center_latitude,
        ST_X(center::geometry) AS center_longitude,
        radius_meters,
        ST_AsGeoJSON(polygon::geometry) AS polygon_geojson,
        is_active,
        metadata
    `;

    const result = await this.pg.query<GeofenceRow>(sql, [
      geofence.id,
      geofence.name,
      geofence.divisionId,
      geofence.zoneType,
      geofence.fenceKind,
      centerLng,
      centerLat,
      radiusMeters,
      polygonGeoJson,
      geofence.isActive,
      JSON.stringify(geofence.metadata ?? {}),
    ]);

    return mapGeofenceRow(result.rows[0]);
  }

  async setGeofenceActive(geofenceId: string, isActive: boolean): Promise<void> {
    await this.pg.query(
      `UPDATE geofences
       SET is_active = $2, updated_at = NOW()
       WHERE id = $1`,
      [geofenceId, isActive],
    );
  }

  async findActiveObstructionsNear(params: {
    divisionId: string;
    point: GeoPoint;
    radiusMeters: number;
  }): Promise<RoadObstructionRecord[]> {
    assertValidGeoPoint(params.point, 'center');

    const sql = `
      ${OBSTRUCTION_BASE_SELECT}
      WHERE o.division_id = $1
        AND o.is_active = TRUE
        AND ST_DWithin(
          o.location,
          ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
          $4
        )
      ORDER BY
        ST_Distance(o.location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography) ASC,
        o.reported_at DESC
    `;

    const result = await this.pg.query<RoadObstructionRow>(sql, [
      params.divisionId,
      params.point.longitude,
      params.point.latitude,
      params.radiusMeters,
    ]);

    return result.rows.map(mapObstructionRow);
  }

  async findDivisionTeams(divisionId: string): Promise<ResponderRecord[]> {
    const sql = `
      ${RESPONDER_BASE_SELECT}
      WHERE r.division_id = $1
      ORDER BY r.team_name ASC
    `;

    const result = await this.pg.query<ResponderRow>(sql, [divisionId]);
    return result.rows.map(mapResponderRow);
  }

  async findMapSnapshot(
    divisionId: string,
    includeSensitiveLocations: boolean,
  ): Promise<{
    incidents: IncidentRecord[];
    responders: ResponderRecord[];
    geofences: GeofenceRecord[];
    obstructions: RoadObstructionRecord[];
  }> {
    const [incidentRes, geofenceRes, obstructionRes, responders] = await Promise.all([
      this.pg.query<IncidentRow>(
        `${INCIDENT_BASE_SELECT}
         WHERE i.division_id = $1
         ORDER BY i.reported_at DESC`,
        [divisionId],
      ),
      this.pg.query<GeofenceRow>(
        `SELECT ${GEOFENCE_BASE_COLUMNS}
         FROM geofences g
         WHERE g.division_id = $1 AND g.is_active = TRUE
         ORDER BY g.id ASC`,
        [divisionId],
      ),
      this.pg.query<RoadObstructionRow>(
        `${OBSTRUCTION_BASE_SELECT}
         WHERE o.division_id = $1 AND o.is_active = TRUE
         ORDER BY o.reported_at DESC`,
        [divisionId],
      ),
      // Citizens must NEVER receive responder GPS coordinates
      includeSensitiveLocations ? this.findDivisionTeams(divisionId) : Promise.resolve([]),
    ]);

    const incidents = incidentRes.rows.map((row) => {
      const mapped = mapIncidentRow(row);
      if (includeSensitiveLocations) {
        return mapped;
      }

      const safePublicPoint =
        mapped.publicLocation ??
        fuzzLocationForCitizen(mapped.location, mapped.id, this.publicFuzzRadiusMeters);

      return {
        ...mapped,
        location: {
          latitude: safePublicPoint.latitude,
          longitude: safePublicPoint.longitude,
        },
        publicLocation: {
          latitude: safePublicPoint.latitude,
          longitude: safePublicPoint.longitude,
        },
      };
    });

    return {
      incidents,
      responders,
      geofences: geofenceRes.rows.map(mapGeofenceRow),
      obstructions: obstructionRes.rows.map(mapObstructionRow),
    };
  }
}
