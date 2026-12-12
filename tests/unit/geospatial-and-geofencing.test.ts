import { describe, expect, it, vi } from 'vitest';
import { InMemoryPersistenceAndGeoAdapter } from '../../src/adapters/mock/in-memory-adapters';
import type { PgClientManager } from '../../src/adapters/postgres/pg-client';
import { PostGisGeospatialRepository } from '../../src/adapters/postgres/postgis-geo.repository';
import {
  fuzzGeoPoint,
  haversineDistanceMeters,
  pointInPolygonRing,
} from '../../src/contracts/geo-math';
import type {
  GeoPoint,
  GeofenceRecord,
  IncidentRecord,
} from '../../src/contracts/persistence.contract';
import { GeofenceEngine } from '../../src/geo/geofence-engine';
import { SpatialClusteringService } from '../../src/geo/spatial-clustering';
import { InMemoryOperationalStore } from '../../src/redis/in-memory-operational-store';

function makeIncident(
  id: string,
  overrides: Partial<IncidentRecord> = {},
): IncidentRecord {
  return {
    id,
    divisionId: 'div-similipal',
    status: 'reported',
    verificationStatus: 'unverified',
    severity: 'high',
    location: { latitude: 21.9681, longitude: 86.0825 },
    reportedAt: '2026-01-15T10:00:00.000Z',
    ...overrides,
  };
}

describe('Geospatial Math, PostGIS SQL Repository, GeofenceEngine, and SpatialClusteringService', () => {
  describe('geo-math primitives', () => {
    it('computes symmetric WGS84 haversine distances accurately', () => {
      const p1: GeoPoint = { latitude: 21.9681, longitude: 86.0825 };
      const p2: GeoPoint = { latitude: 21.9781, longitude: 86.0925 };

      expect(haversineDistanceMeters(p1, p1)).toBe(0);
      const d12 = haversineDistanceMeters(p1, p2);
      const d21 = haversineDistanceMeters(p2, p1);
      expect(d12).toBeCloseTo(d21, 6);
      expect(d12).toBeGreaterThan(1400);
      expect(d12).toBeLessThan(1600);

      // ~1 degree latitude at equator is ~111,195 m
      const eqDist = haversineDistanceMeters(
        { latitude: 0, longitude: 0 },
        { latitude: 1, longitude: 0 },
      );
      expect(eqDist).toBeGreaterThan(111_000);
      expect(eqDist).toBeLessThan(111_400);
    });

    it('checks pointInPolygonRing accurately and rejects degenerate rings', () => {
      const squareRing: Array<[number, number]> = [
        [86.0, 21.9],
        [86.1, 21.9],
        [86.1, 22.0],
        [86.0, 22.0],
        [86.0, 21.9],
      ];

      expect(pointInPolygonRing({ latitude: 21.95, longitude: 86.05 }, squareRing)).toBe(true);
      expect(pointInPolygonRing({ latitude: 22.05, longitude: 86.05 }, squareRing)).toBe(false);
      expect(
        pointInPolygonRing({ latitude: 21.95, longitude: 86.05 }, [
          [86.0, 21.9],
          [86.1, 21.9],
        ]),
      ).toBe(false);
    });

    it('fuzzGeoPoint is deterministic per seedKey and respects radius bounds', () => {
      const exact: GeoPoint = { latitude: 21.9681, longitude: 86.0825 };

      expect(fuzzGeoPoint(exact, 0, 'seed-1')).toEqual(exact);

      const f1 = fuzzGeoPoint(exact, 750, 'incident-42');
      const f2 = fuzzGeoPoint(exact, 750, 'incident-42');
      const fOther = fuzzGeoPoint(exact, 750, 'incident-99');

      expect(f1).toEqual(f2);
      expect(f1).not.toEqual(fOther);
      expect(f1).not.toEqual(exact);

      const offsetMeters = haversineDistanceMeters(exact, f1);
      // Fuzz offset is 35%..100% of radius (plus <= ~2m due to 5-decimal rounding)
      expect(offsetMeters).toBeGreaterThanOrEqual(750 * 0.35 - 5);
      expect(offsetMeters).toBeLessThanOrEqual(750 + 5);
    });
  });

  describe('PostGisGeospatialRepository parameterized SQL and citizen privacy', () => {
    function createMockPg() {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      const pg = { query } as unknown as PgClientManager;
      return { pg, query };
    }

    it('uses parameterized $1..$N SQL with SRID 4326, ST_Distance, ST_DWithin, and ST_Covers', async () => {
      const { pg, query } = createMockPg();
      const repo = new PostGisGeospatialRepository(pg);

      query.mockResolvedValueOnce({ rows: [{ distance_meters: '1523.4' }] });
      const dist = await repo.calculateDistanceMeters(
        { latitude: 21.96, longitude: 86.08 },
        { latitude: 21.97, longitude: 86.09 },
      );
      expect(dist).toBe(1523.4);
      const [distSql, distParams] = query.mock.calls[0];
      expect(distSql).toContain('ST_Distance');
      expect(distSql).toContain('4326');
      expect(distSql).toContain('$1');
      expect(distSql).toContain('$4');
      expect(distParams).toEqual([86.08, 21.96, 86.09, 21.97]);

      query.mockResolvedValueOnce({ rows: [] });
      await repo.findNearbyVillages({
        point: { latitude: 21.96, longitude: 86.08 },
        radiusMeters: 5000,
        divisionId: 'div-similipal',
        limit: 10,
      });
      const [vilSql, vilParams] = query.mock.calls[1];
      expect(vilSql).toContain('ST_DWithin');
      expect(vilSql).toContain('ST_Distance');
      expect(vilSql).toContain('4326');
      expect(vilSql).toContain('v.division_id = $4');
      expect(vilSql).toContain('LIMIT $5');
      expect(vilParams).toEqual([86.08, 21.96, 5000, 'div-similipal', 10]);

      query.mockResolvedValueOnce({ rows: [{ is_inside: true }] });
      const inside = await repo.isPointInPolygon(
        { latitude: 21.95, longitude: 86.05 },
        [
          [86.0, 21.9],
          [86.1, 21.9],
          [86.1, 22.0],
          [86.0, 22.0],
        ],
      );
      expect(inside).toBe(true);
      const [polySql, polyParams] = query.mock.calls[2];
      expect(polySql).toContain('ST_Covers');
      expect(polySql).toContain('ST_GeomFromGeoJSON($1)');
      expect(polySql).toContain('4326');
      expect(polyParams[1]).toBe(86.05);
      expect(polyParams[2]).toBe(21.95);

      query.mockResolvedValueOnce({ rows: [] });
      await repo.evaluateActiveGeofences({
        point: { latitude: 21.95, longitude: 86.05 },
        divisionId: 'div-similipal',
      });
      const [evalSql, evalParams] = query.mock.calls[3];
      expect(evalSql).toContain('ST_DWithin');
      expect(evalSql).toContain('ST_Covers');
      expect(evalSql).toContain('ST_Distance');
      expect(evalSql).toContain('4326');
      expect(evalSql).toContain('g.division_id = $3');
      expect(evalParams).toEqual([86.05, 21.95, 'div-similipal']);

      query.mockResolvedValueOnce({ rows: [] });
      await repo.findIncidentsInRadius({
        point: { latitude: 21.95, longitude: 86.05 },
        radiusMeters: 2000,
        divisionId: 'div-similipal',
        statuses: ['reported', 'verified'],
        sinceIso: '2026-01-15T08:00:00.000Z',
      });
      const [incSql, incParams] = query.mock.calls[4];
      expect(incSql).toContain('ST_DWithin');
      expect(incSql).toContain('4326');
      expect(incSql).toContain('$4');
      expect(incSql).toContain('$5');
      expect(incSql).toContain('$6');
      expect(incParams).toEqual([
        86.05,
        21.95,
        2000,
        'div-similipal',
        ['reported', 'verified'],
        '2026-01-15T08:00:00.000Z',
      ]);
    });

    it('redacts responder locations and fuzzes incident locations in citizen-safe findMapSnapshot', async () => {
      const { pg, query } = createMockPg();
      const repo = new PostGisGeospatialRepository(pg, { publicFuzzRadiusMeters: 750 });

      const exactIncidentRow = {
        id: 'inc-101',
        division_id: 'div-similipal',
        status: 'verified',
        verification_status: 'verified',
        severity: 'high',
        latitude: 21.9681,
        longitude: 86.0825,
        public_latitude: null,
        public_longitude: null,
        cluster_id: null,
        reported_at: '2026-01-15T10:00:00.000Z',
        verified_at: '2026-01-15T10:05:00.000Z',
      };

      // Citizen snapshot executes 3 queries (incidents, geofences, obstructions) and skips findDivisionTeams
      query
        .mockResolvedValueOnce({ rows: [exactIncidentRow] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });

      const citizenSnapshot = await repo.findMapSnapshot('div-similipal', false);
      expect(query).toHaveBeenCalledTimes(3);
      expect(citizenSnapshot.responders).toEqual([]);
      expect(citizenSnapshot.incidents).toHaveLength(1);
      expect(citizenSnapshot.incidents[0].location).not.toEqual({
        latitude: 21.9681,
        longitude: 86.0825,
      });
      const fuzzDist = haversineDistanceMeters(
        { latitude: 21.9681, longitude: 86.0825 },
        citizenSnapshot.incidents[0].location,
      );
      expect(fuzzDist).toBeLessThanOrEqual(755);

      // Staff snapshot executes 4 queries including findDivisionTeams and returns exact coordinates
      query.mockClear();
      query
        .mockResolvedValueOnce({ rows: [exactIncidentRow] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'resp-1',
              user_id: 'u-1',
              team_name: 'Alpha',
              division_id: 'div-similipal',
              status: 'available',
              tracking_consent: true,
              active_duty: true,
              capabilities: [],
              active_assignment_count: 0,
              max_workload: 2,
              latitude: 21.965,
              longitude: 86.08,
              last_seen_at: '2026-01-15T10:04:00.000Z',
            },
          ],
        });

      const staffSnapshot = await repo.findMapSnapshot('div-similipal', true);
      expect(query).toHaveBeenCalledTimes(4);
      expect(staffSnapshot.responders).toHaveLength(1);
      expect(staffSnapshot.incidents[0].location).toEqual({
        latitude: 21.9681,
        longitude: 86.0825,
      });
    });
  });

  describe('GeofenceEngine', () => {
    it('detects circular and polygon enter/exit transitions, prevents duplicates, sets advisoryOnly: true, and persists events', async () => {
      const adapter = new InMemoryPersistenceAndGeoAdapter();
      const stateStore = new InMemoryOperationalStore();
      const engine = new GeofenceEngine(adapter, adapter, stateStore);

      const circleFence: GeofenceRecord = {
        id: 'gf-village-circle',
        name: 'Jashipur Village Buffer',
        divisionId: 'div-similipal',
        zoneType: 'village_buffer',
        fenceKind: 'circle',
        center: { latitude: 21.9681, longitude: 86.0825 },
        radiusMeters: 500,
        isActive: true,
      };

      const polygonFence: GeofenceRecord = {
        id: 'gf-corridor-poly',
        name: 'Similipal Corridor',
        divisionId: 'div-similipal',
        zoneType: 'elephant_corridor',
        fenceKind: 'polygon',
        polygonRing: [
          [86.07, 21.96],
          [86.09, 21.96],
          [86.09, 21.98],
          [86.07, 21.98],
        ],
        isActive: true,
      };

      await engine.upsertGeofence(circleFence);
      const storedPoly = await engine.upsertGeofence(polygonFence);
      // Polygon ring should be auto-closed
      expect(storedPoly.polygonRing?.[0]).toEqual(
        storedPoly.polygonRing?.[storedPoly.polygonRing.length - 1],
      );

      // Direct geometry checks
      expect(
        await engine.isPointInsideGeofence({ latitude: 21.9681, longitude: 86.0825 }, circleFence),
      ).toBe(true);
      expect(
        await engine.isPointInsideGeofence({ latitude: 21.9681, longitude: 86.0825 }, storedPoly),
      ).toBe(true);

      // 1. Enter both geofences
      const enterTransitions = await engine.evaluatePosition({
        entityType: 'responder',
        entityId: 'resp-1',
        divisionId: 'div-similipal',
        point: { latitude: 21.9681, longitude: 86.0825 },
        occurredAt: '2026-01-15T10:00:00.000Z',
      });

      expect(enterTransitions).toHaveLength(2);
      expect(enterTransitions.every((t) => t.transition === 'enter')).toBe(true);
      expect(enterTransitions.every((t) => t.advisoryOnly === true)).toBe(true);
      expect(adapter.geofenceEvents).toHaveLength(2);

      // 2. Same inside position -> duplicate enter prevented
      const repeatInside = await engine.evaluatePosition({
        entityType: 'responder',
        entityId: 'resp-1',
        divisionId: 'div-similipal',
        point: { latitude: 21.9682, longitude: 86.0826 },
        occurredAt: '2026-01-15T10:00:30.000Z',
      });
      expect(repeatInside).toEqual([]);
      expect(adapter.geofenceEvents).toHaveLength(2);

      // 3. Move outside both -> emits exit for both
      const exitTransitions = await engine.evaluatePosition({
        entityType: 'responder',
        entityId: 'resp-1',
        divisionId: 'div-similipal',
        point: { latitude: 22.05, longitude: 86.15 },
        occurredAt: '2026-01-15T10:02:00.000Z',
      });
      expect(exitTransitions).toHaveLength(2);
      expect(exitTransitions.every((t) => t.transition === 'exit')).toBe(true);
      expect(exitTransitions.every((t) => t.advisoryOnly === true)).toBe(true);
      expect(adapter.geofenceEvents).toHaveLength(4);

      // 4. Repeat outside -> no duplicate exit
      const repeatOutside = await engine.evaluatePosition({
        entityType: 'responder',
        entityId: 'resp-1',
        divisionId: 'div-similipal',
        point: { latitude: 22.06, longitude: 86.16 },
        occurredAt: '2026-01-15T10:03:00.000Z',
      });
      expect(repeatOutside).toEqual([]);

      // 5. Deactivate circle fence, keep polygon active; re-enter -> only polygon triggers
      await engine.deactivateGeofence('gf-village-circle');
      expect(
        await engine.isPointInsideGeofence(
          { latitude: 21.9681, longitude: 86.0825 },
          { ...circleFence, isActive: false },
        ),
      ).toBe(false);

      const onlyPolyEnter = await engine.evaluatePosition({
        entityType: 'responder',
        entityId: 'resp-1',
        divisionId: 'div-similipal',
        point: { latitude: 21.9681, longitude: 86.0825 },
        occurredAt: '2026-01-15T10:04:00.000Z',
      });
      expect(onlyPolyEnter).toHaveLength(1);
      expect(onlyPolyEnter[0].geofenceId).toBe('gf-corridor-poly');

      // Reactivate circle fence -> triggers enter on next evaluation
      await engine.activateGeofence('gf-village-circle');
      const circleReactivatedEnter = await engine.evaluatePosition({
        entityType: 'responder',
        entityId: 'resp-1',
        divisionId: 'div-similipal',
        point: { latitude: 21.9681, longitude: 86.0825 },
        occurredAt: '2026-01-15T10:05:00.000Z',
      });
      expect(circleReactivatedEnter).toHaveLength(1);
      expect(circleReactivatedEnter[0].geofenceId).toBe('gf-village-circle');
    });
  });

  describe('SpatialClusteringService', () => {
    it('clusters nearby incidents within time window, excludes false_alarm/rejected, and keeps unverified clusters advisory until corroborated', async () => {
      const adapter = new InMemoryPersistenceAndGeoAdapter();
      const refTime = '2026-01-15T10:00:00.000Z';

      // Two unverified active reports nearby
      adapter.incidents.set(
        'inc-1',
        makeIncident('inc-1', {
          location: { latitude: 21.968, longitude: 86.082 },
          reportedAt: '2026-01-15T09:30:00.000Z',
          verificationStatus: 'unverified',
        }),
      );
      adapter.incidents.set(
        'inc-2',
        makeIncident('inc-2', {
          location: { latitude: 21.97, longitude: 86.084 },
          reportedAt: '2026-01-15T09:45:00.000Z',
          verificationStatus: 'pending_review',
        }),
      );
      // Should be excluded: false_alarm, rejected, resolved, and outside time window
      adapter.incidents.set(
        'inc-false',
        makeIncident('inc-false', {
          status: 'false_alarm',
          verificationStatus: 'verified',
          reportedAt: '2026-01-15T09:50:00.000Z',
        }),
      );
      adapter.incidents.set(
        'inc-rejected',
        makeIncident('inc-rejected', {
          status: 'reported',
          verificationStatus: 'rejected',
          reportedAt: '2026-01-15T09:51:00.000Z',
        }),
      );
      adapter.incidents.set(
        'inc-resolved',
        makeIncident('inc-resolved', {
          status: 'resolved',
          verificationStatus: 'verified',
          reportedAt: '2026-01-15T09:52:00.000Z',
        }),
      );
      adapter.incidents.set(
        'inc-old',
        makeIncident('inc-old', {
          status: 'verified',
          verificationStatus: 'verified',
          reportedAt: '2026-01-15T07:00:00.000Z',
        }),
      );

      const service = new SpatialClusteringService(adapter, {
        radiusMeters: 2000,
        windowMinutes: 120,
        minIncidentsForCluster: 2,
        minVerifiedForCorroboration: 1,
      });

      const advisoryResult = await service.evaluateCluster({
        divisionId: 'div-similipal',
        point: { latitude: 21.969, longitude: 86.083 },
        referenceTimeIso: refTime,
      });

      expect(advisoryResult).not.toBeNull();
      expect(advisoryResult?.cluster.status).toBe('advisory');
      expect(advisoryResult?.cluster.incidentCount).toBe(2);
      expect(advisoryResult?.cluster.verifiedCount).toBe(0);
      expect(advisoryResult?.cluster.incidentIds).toEqual(['inc-1', 'inc-2']);
      expect(advisoryResult?.cluster.centroid).toEqual({
        latitude: 21.969,
        longitude: 86.083,
      });

      // Verify inc-2 -> cluster becomes corroborated
      adapter.incidents.set(
        'inc-2',
        makeIncident('inc-2', {
          location: { latitude: 21.97, longitude: 86.084 },
          reportedAt: '2026-01-15T09:45:00.000Z',
          status: 'verified',
          verificationStatus: 'verified',
        }),
      );

      const corroboratedResult = await service.evaluateCluster({
        divisionId: 'div-similipal',
        point: { latitude: 21.969, longitude: 86.083 },
        referenceTimeIso: refTime,
      });

      expect(corroboratedResult?.cluster.status).toBe('corroborated');
      expect(corroboratedResult?.cluster.verifiedCount).toBe(1);
      expect(corroboratedResult?.payload.status).toBe('corroborated');
    });

    it('returns null when fewer than minIncidentsForCluster eligible incidents exist', async () => {
      const adapter = new InMemoryPersistenceAndGeoAdapter();
      adapter.incidents.set(
        'inc-only-1',
        makeIncident('inc-only-1', { reportedAt: '2026-01-15T09:50:00.000Z' }),
      );

      const service = new SpatialClusteringService(adapter, {
        minIncidentsForCluster: 2,
      });

      const result = await service.evaluateCluster({
        divisionId: 'div-similipal',
        point: { latitude: 21.9681, longitude: 86.0825 },
        referenceTimeIso: '2026-01-15T10:00:00.000Z',
      });
      expect(result).toBeNull();
    });
  });
});
