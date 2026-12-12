import { describe, expect, it } from 'vitest';
import { InMemoryPersistenceAndGeoAdapter } from '../../src/adapters/mock/in-memory-adapters';
import {
  findSegmentObstructions,
  StraightLineRoutingProvider,
} from '../../src/adapters/routing/routing-provider';
import { loadEnv } from '../../src/config/env';
import type { AiPlanEventPayload } from '../../src/contracts/events.contract';
import type {
  IncidentRecord,
  ResponderRecord,
  RoadObstructionRecord,
} from '../../src/contracts/persistence.contract';
import { SpatialClusteringService } from '../../src/geo/spatial-clustering';
import { PatrolReassessmentService } from '../../src/patrol/reassessment-service';
import { PatrolSuitabilityEngine } from '../../src/patrol/suitability-engine';
import { InMemoryOperationalStore } from '../../src/redis/in-memory-operational-store';
import { AiSpatialService } from '../../src/services/ai-spatial.service';

function makeIncident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id: 'inc-101',
    divisionId: 'div-similipal',
    status: 'verified',
    verificationStatus: 'verified',
    severity: 'high',
    location: { latitude: 21.98, longitude: 86.1 },
    reportedAt: '2026-01-15T10:00:00.000Z',
    verifiedAt: '2026-01-15T10:02:00.000Z',
    ...overrides,
  };
}

function makeTeam(id: string, overrides: Partial<ResponderRecord> = {}): ResponderRecord {
  return {
    id,
    userId: `user-${id}`,
    teamName: `Team ${id}`,
    divisionId: 'div-similipal',
    status: 'available',
    trackingConsent: true,
    activeDuty: true,
    capabilities: ['tranquilizer_kit', 'crowd_control'],
    activeAssignmentCount: 0,
    maxWorkload: 2,
    location: { latitude: 21.97, longitude: 86.09 },
    ...overrides,
  };
}

function makeObstruction(
  id: string,
  overrides: Partial<RoadObstructionRecord> = {},
): RoadObstructionRecord {
  return {
    id,
    divisionId: 'div-similipal',
    incidentId: 'inc-101',
    reportedByUserId: 'user-resp-1',
    description: 'Fallen sal tree blocking forest road',
    severity: 'blocking',
    location: { latitude: 21.975, longitude: 86.095 },
    radiusMeters: 250,
    isActive: true,
    reportedAt: '2026-01-15T10:03:00.000Z',
    ...overrides,
  };
}

describe('Patrol Intelligence, Routing, Reassessment, and AiSpatialService', () => {
  describe('StraightLineRoutingProvider', () => {
    it('marks isStraightLineApprox: true and detects active obstruction segment intersections', async () => {
      const provider = new StraightLineRoutingProvider({ assumedSpeedKmh: 36 }); // 10 m/s
      const origin = { latitude: 21.97, longitude: 86.09 };
      const destination = { latitude: 21.98, longitude: 86.1 };

      const clearRoute = await provider.estimateRoute({ origin, destination });
      expect(clearRoute.isStraightLineApprox).toBe(true);
      expect(clearRoute.providerName).toBe('straight_line');
      expect(clearRoute.routeFeasible).toBe(true);
      expect(clearRoute.obstructedByIds).toEqual([]);
      expect(clearRoute.distanceMeters).toBeGreaterThan(1000);
      expect(clearRoute.durationSeconds).toBe(Math.round(clearRoute.distanceMeters / 10));

      const midpointObstruction = makeObstruction('obs-mid', {
        location: { latitude: 21.975, longitude: 86.095 },
        radiusMeters: 150,
        isActive: true,
      });
      const inactiveObstruction = makeObstruction('obs-inactive', {
        location: { latitude: 21.975, longitude: 86.095 },
        radiusMeters: 500,
        isActive: false,
      });
      const distantObstruction = makeObstruction('obs-far', {
        location: { latitude: 22.1, longitude: 86.25 },
        radiusMeters: 250,
        isActive: true,
      });

      const obstructedIds = findSegmentObstructions(origin, destination, [
        midpointObstruction,
        inactiveObstruction,
        distantObstruction,
      ]);
      expect(obstructedIds).toEqual(['obs-mid']);

      const blockedRoute = await provider.estimateRoute({
        origin,
        destination,
        activeObstructions: [midpointObstruction, inactiveObstruction, distantObstruction],
      });
      expect(blockedRoute.isStraightLineApprox).toBe(true);
      expect(blockedRoute.routeFeasible).toBe(false);
      expect(blockedRoute.obstructedByIds).toEqual(['obs-mid']);
    });
  });

  describe('PatrolSuitabilityEngine', () => {
    it('ranks candidates deterministically, disqualifies ineligible teams, applies capability & obstruction scoring, and never mutates input', async () => {
      const nowMs = Date.parse('2026-01-15T10:05:00.000Z');
      const routingProvider = new StraightLineRoutingProvider({ assumedSpeedKmh: 35 });
      const engine = new PatrolSuitabilityEngine({
        routingProvider,
        gpsStaleThresholdSeconds: 90,
        now: () => new Date(nowMs),
      });

      const incident = makeIncident();
      const teams: ResponderRecord[] = [
        // Best candidate: close, clear, available, matching capabilities
        makeTeam('resp-best', {
          location: { latitude: 21.978, longitude: 86.098 },
          capabilities: ['tranquilizer_kit', 'crowd_control'],
        }),
        // Obstructed & missing capability: further penalized (-20 route, 10/20 capabilities)
        makeTeam('resp-obstructed', {
          location: { latitude: 21.97, longitude: 86.09 },
          capabilities: ['crowd_control'],
        }),
        // Disqualified: offline
        makeTeam('resp-offline', { status: 'offline' }),
        // Disqualified: unavailable
        makeTeam('resp-unavailable', { status: 'unavailable' }),
        // Disqualified: not on active duty
        makeTeam('resp-offduty', { activeDuty: false }),
        // Disqualified: workload full
        makeTeam('resp-full', { activeAssignmentCount: 2, maxWorkload: 2 }),
        // Disqualified: cross-division
        makeTeam('resp-other-div', { divisionId: 'div-dhenkanal' }),
        // Disqualified: no location and stale live GPS
        makeTeam('resp-noloc', { location: undefined }),
      ];

      const latestLocations = [
        {
          responderId: 'resp-noloc',
          divisionId: 'div-similipal',
          latitude: 21.979,
          longitude: 86.099,
          accuracyMeters: 10,
          recordedAt: new Date(nowMs - 150_000).toISOString(),
          receivedAt: new Date(nowMs - 150_000).toISOString(),
          trackingStatus: 'active' as const,
        },
      ];

      const obstructions = [
        // Directly between resp-obstructed (21.97, 86.09) and incident (21.98, 86.10), away from resp-best (21.978, 86.098)
        makeObstruction('obs-1', {
          location: { latitude: 21.973, longitude: 86.093 },
          radiusMeters: 200,
        }),
      ];

      const snapshotBefore = JSON.stringify({ incident, teams, latestLocations, obstructions });

      const ranked = await engine.rankCandidates({
        incident,
        teams,
        latestLocations,
        obstructions,
        requiredCapabilities: ['tranquilizer_kit', 'crowd_control'],
      });

      // Strictly read-only: inputs untouched
      expect(JSON.stringify({ incident, teams, latestLocations, obstructions })).toBe(
        snapshotBefore,
      );

      expect(ranked.map((r) => r.responderId)).toEqual([
        'resp-best',
        'resp-obstructed',
        'resp-full',
        'resp-noloc',
        'resp-offduty',
        'resp-offline',
        'resp-other-div',
        'resp-unavailable',
      ]);

      const best = ranked[0];
      expect(best.eligible).toBe(true);
      expect(best.routeFeasible).toBe(true);
      expect(best.suitabilityScore).toBeGreaterThan(ranked[1].suitabilityScore);

      const obstructed = ranked[1];
      expect(obstructed.eligible).toBe(true);
      expect(obstructed.routeFeasible).toBe(false);
      expect(obstructed.obstructedByIds).toEqual(['obs-1']);

      for (const disqualified of ranked.slice(2)) {
        expect(disqualified.eligible).toBe(false);
        expect(disqualified.suitabilityScore).toBe(0);
        expect(disqualified.disqualificationReason).toBeTruthy();
      }
    });
  });

  describe('PatrolReassessmentService', () => {
    function setupReassessment() {
      const nowMs = Date.parse('2026-01-15T10:10:00.000Z');
      const adapter = new InMemoryPersistenceAndGeoAdapter();
      const stateStore = new InMemoryOperationalStore({ now: () => nowMs });
      const routingProvider = new StraightLineRoutingProvider();
      const suitabilityEngine = new PatrolSuitabilityEngine({
        routingProvider,
        now: () => new Date(nowMs),
      });

      adapter.incidents.set('inc-101', makeIncident({ id: 'inc-101', status: 'assigned' }));
      adapter.incidents.set(
        'inc-resolved',
        makeIncident({ id: 'inc-resolved', status: 'resolved' }),
      );
      adapter.responders.set('resp-1', makeTeam('resp-1'));
      adapter.responders.set(
        'resp-2',
        makeTeam('resp-2', { location: { latitude: 21.975, longitude: 86.095 } }),
      );

      const emitted: Array<{ eventName: 'ai:plan:revised'; rooms: string[]; payload: AiPlanEventPayload }> = [];

      const service = new PatrolReassessmentService({
        persistence: adapter,
        geospatialRepo: adapter,
        stateStore,
        suitabilityEngine,
        onPlanRevised: (evt) => {
          emitted.push(evt);
        },
        now: () => new Date(nowMs),
      });

      return { adapter, stateStore, service, emitted };
    }

    it('emits ai:plan:revised with requiresOfficerApproval: true on obstruction, assignment rejection, responder unavailability, and stale GPS', async () => {
      const { service, emitted, adapter } = setupReassessment();

      // 1. Road obstruction reported
      const obsPlans = await service.handleObstructionReported(
        makeObstruction('obs-road-1', { description: 'Landslide on main road' }),
      );
      expect(obsPlans).toHaveLength(1);
      expect(obsPlans[0].requiresOfficerApproval).toBe(true);
      expect(obsPlans[0].triggerReason).toContain('Road obstruction reported');

      // 2. Assignment rejected
      const rejPlan = await service.handleAssignmentRejected({
        incidentId: 'inc-101',
        responderId: 'resp-1',
        reason: 'Vehicle flat tire',
      });
      expect(rejPlan).not.toBeNull();
      expect(rejPlan?.requiresOfficerApproval).toBe(true);
      expect(rejPlan?.triggerReason).toContain('Assignment rejected by responder resp-1');

      // 3. Responder unavailability
      await adapter.updateResponderStatus('resp-1', 'unavailable');
      const unavailPlans = await service.handleResponderStateChange({
        divisionId: 'div-similipal',
        responderId: 'resp-1',
        triggerReason: 'Responder resp-1 became unavailable',
      });
      expect(unavailPlans).toHaveLength(1);
      expect(unavailPlans[0].requiresOfficerApproval).toBe(true);
      expect(unavailPlans[0].recommendedCandidates.map((c) => c.responderId)).toEqual(['resp-2']);

      // 4. Stale GPS
      const stalePlans = await service.handleStaleGps({
        divisionId: 'div-similipal',
        responderId: 'resp-2',
        ageSeconds: 145,
      });
      expect(stalePlans).toHaveLength(1);
      expect(stalePlans[0].requiresOfficerApproval).toBe(true);
      expect(stalePlans[0].triggerReason).toContain('GPS telemetry is stale (145s old)');

      expect(emitted).toHaveLength(4);
      for (const evt of emitted) {
        expect(evt.eventName).toBe('ai:plan:revised');
        expect(evt.rooms).toEqual(['division:div-similipal', 'incident:inc-101']);
        expect(evt.payload.requiresOfficerApproval).toBe(true);
      }
    });

    it('skips terminal or missing incidents', async () => {
      const { service, emitted } = setupReassessment();
      expect(
        await service.reassessIncident({ incidentId: 'inc-missing', triggerReason: 'test' }),
      ).toBeNull();
      expect(
        await service.reassessIncident({ incidentId: 'inc-resolved', triggerReason: 'test' }),
      ).toBeNull();
      expect(emitted).toHaveLength(0);
    });
  });

  describe('AiSpatialService', () => {
    it('provides read-only available responders, nearby villages, incident spatial context, and patrol candidate recommendations', async () => {
      const nowMs = Date.parse('2026-01-15T10:15:00.000Z');
      const env = loadEnv({ NODE_ENV: 'test', AUTH_PROVIDER_MODE: 'mock' });
      const adapter = new InMemoryPersistenceAndGeoAdapter();
      const stateStore = new InMemoryOperationalStore({ now: () => nowMs });
      const routingProvider = new StraightLineRoutingProvider();
      const suitabilityEngine = new PatrolSuitabilityEngine({
        routingProvider,
        now: () => new Date(nowMs),
      });
      const clusteringService = new SpatialClusteringService(adapter, {
        minIncidentsForCluster: 2,
      });

      adapter.villages.set('vil-1', {
        id: 'vil-1',
        name: 'Jashipur Hamlet',
        divisionId: 'div-similipal',
        population: 1200,
        center: { latitude: 21.979, longitude: 86.099 },
      });

      adapter.responders.set('resp-1', makeTeam('resp-1'));
      adapter.responders.set(
        'resp-2',
        makeTeam('resp-2', { status: 'dispatched', activeAssignmentCount: 1 }),
      );
      adapter.responders.set(
        'resp-3',
        makeTeam('resp-3', { activeAssignmentCount: 2, maxWorkload: 2 }),
      );

      // Update live GPS & presence for resp-1
      await stateStore.markSocketConnected({
        responderId: 'resp-1',
        userId: 'user-resp-1',
        divisionId: 'div-similipal',
        socketId: 'sock-1',
        status: 'available',
      });
      await stateStore.setLatestLocation({
        responderId: 'resp-1',
        divisionId: 'div-similipal',
        latitude: 21.9785,
        longitude: 86.0985,
        accuracyMeters: 10,
        recordedAt: new Date(nowMs - 5000).toISOString(),
        receivedAt: new Date(nowMs - 5000).toISOString(),
        trackingStatus: 'active',
      });

      adapter.incidents.set('inc-101', makeIncident({ id: 'inc-101', reportedAt: new Date(nowMs - 60_000).toISOString() }));
      adapter.incidents.set('inc-102', makeIncident({ id: 'inc-102', reportedAt: new Date(nowMs - 30_000).toISOString() }));
      adapter.obstructions.set('obs-1', makeObstruction('obs-1'));

      const aiService = new AiSpatialService({
        env,
        persistence: adapter,
        geospatialRepo: adapter,
        stateStore,
        suitabilityEngine,
        clusteringService,
      });

      const available = await aiService.getAvailableResponders('div-similipal');
      expect(available).toHaveLength(1);
      expect(available[0].id).toBe('resp-1');
      expect(available[0].location).toEqual({ latitude: 21.9785, longitude: 86.0985 });

      const nearbyVillages = await aiService.getNearbyVillages({
        point: { latitude: 21.98, longitude: 86.1 },
        radiusMeters: 5000,
        divisionId: 'div-similipal',
      });
      expect(nearbyVillages.map((v) => v.id)).toEqual(['vil-1']);

      const context = await aiService.getIncidentSpatialContext('inc-101');
      expect(context).not.toBeNull();
      expect(context?.incident.id).toBe('inc-101');
      expect(context?.nearbyVillages.map((v) => v.id)).toEqual(['vil-1']);
      expect(context?.nearbyResponders.length).toBeGreaterThanOrEqual(2);
      expect(context?.activeObstructions.map((o) => o.id)).toEqual(['obs-1']);
      expect(context?.cluster?.incidentCount).toBe(2);

      expect(await aiService.getIncidentSpatialContext('inc-missing')).toBeNull();

      const recommendations = await aiService.recommendPatrolCandidates({
        incidentId: 'inc-101',
        requiredCapabilities: ['tranquilizer_kit'],
      });
      expect(recommendations.length).toBe(3);
      expect(recommendations[0].responderId).toBe('resp-1');
      expect(recommendations[0].eligible).toBe(true);
      expect(recommendations.find((r) => r.responderId === 'resp-3')?.eligible).toBe(false);

      expect(
        await aiService.recommendPatrolCandidates({ incidentId: 'inc-missing' }),
      ).toEqual([]);
    });
  });
});
