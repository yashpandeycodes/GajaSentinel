import type { PatrolCandidateScore } from '../contracts/ai.contract';
import type { ResponderOperationalStatus } from '../contracts/events.contract';
import type {
  GeoPoint,
  IncidentRecord,
  ResponderRecord,
  RoadObstructionRecord,
} from '../contracts/persistence.contract';
import type { CachedResponderLocation } from '../contracts/redis.contract';
import type { RoutingProvider } from '../contracts/routing.contract';

export interface PatrolSuitabilityEngineOptions {
  routingProvider: RoutingProvider;
  gpsStaleThresholdSeconds?: number;
  eligibleStatuses?: ResponderOperationalStatus[];
  now?: () => Date;
}

export interface RankCandidatesParams {
  incident: IncidentRecord;
  teams: ResponderRecord[];
  latestLocations?: CachedResponderLocation[];
  obstructions?: RoadObstructionRecord[];
  requiredCapabilities?: string[];
}

const DEFAULT_ELIGIBLE_STATUSES: ResponderOperationalStatus[] = [
  'available',
  'dispatched',
  'on_scene',
];

const STATUS_BONUS: Record<ResponderOperationalStatus, number> = {
  available: 10,
  dispatched: 4,
  on_scene: 2,
  unavailable: 0,
  offline: 0,
};

export class PatrolSuitabilityEngine {
  private readonly routingProvider: RoutingProvider;
  private readonly gpsStaleThresholdSeconds: number;
  private readonly eligibleStatuses: Set<ResponderOperationalStatus>;
  private readonly now: () => Date;

  constructor(options: PatrolSuitabilityEngineOptions) {
    this.routingProvider = options.routingProvider;
    this.gpsStaleThresholdSeconds = options.gpsStaleThresholdSeconds ?? 90;
    const configuredStatuses = options.eligibleStatuses ?? DEFAULT_ELIGIBLE_STATUSES;
    // Never allow offline or unavailable even if misconfigured
    this.eligibleStatuses = new Set(
      configuredStatuses.filter((s) => s !== 'offline' && s !== 'unavailable'),
    );
    this.now = options.now ?? (() => new Date());
  }

  private resolveLocation(
    team: ResponderRecord,
    cachedLocation: CachedResponderLocation | undefined,
    nowMs: number,
  ): { point?: GeoPoint; reasons: string[]; hadStaleLiveGps: boolean } {
    if (cachedLocation) {
      const recordedMs = Date.parse(cachedLocation.recordedAt);
      const ageSeconds = Number.isFinite(recordedMs)
        ? Math.max(0, Math.floor((nowMs - recordedMs) / 1000))
        : Number.POSITIVE_INFINITY;

      if (ageSeconds <= this.gpsStaleThresholdSeconds) {
        return {
          point: {
            latitude: cachedLocation.latitude,
            longitude: cachedLocation.longitude,
          },
          reasons: [`Using fresh live GPS location (${ageSeconds}s old)`],
          hadStaleLiveGps: false,
        };
      }

      if (team.location) {
        return {
          point: team.location,
          reasons: [
            `Live GPS is stale (${Number.isFinite(ageSeconds) ? `${ageSeconds}s` : 'invalid timestamp'}); falling back to last known team location`,
          ],
          hadStaleLiveGps: true,
        };
      }

      return {
        reasons: [
          `Live GPS is stale (${Number.isFinite(ageSeconds) ? `${ageSeconds}s` : 'invalid timestamp'}) and no fallback team location is recorded`,
        ],
        hadStaleLiveGps: true,
      };
    }

    if (team.location) {
      return {
        point: team.location,
        reasons: ['Using last known team location (no live GPS stream)'],
        hadStaleLiveGps: false,
      };
    }

    return {
      reasons: ['No live or known location available'],
      hadStaleLiveGps: false,
    };
  }

  private buildDisqualifiedScore(
    team: ResponderRecord,
    disqualificationReason: string,
    extraReasons: string[] = [],
  ): PatrolCandidateScore {
    return {
      responderId: team.id,
      teamName: team.teamName,
      divisionId: team.divisionId,
      status: team.status,
      eligible: false,
      disqualificationReason,
      suitabilityScore: 0,
      distanceMeters: 0,
      estimatedTravelMinutes: 0,
      isStraightLineApprox: true,
      distanceLabel: 'Unavailable (candidate disqualified)',
      routeFeasible: false,
      obstructedByIds: [],
      activeAssignmentCount: team.activeAssignmentCount,
      maxWorkload: team.maxWorkload,
      reasons: [disqualificationReason, ...extraReasons],
    };
  }

  async rankCandidates(params: RankCandidatesParams): Promise<PatrolCandidateScore[]> {
    const nowMs = this.now().getTime();
    const locationsByResponder = new Map<string, CachedResponderLocation>();
    for (const loc of params.latestLocations ?? []) {
      locationsByResponder.set(loc.responderId, loc);
    }

    const requiredCaps = (params.requiredCapabilities ?? [])
      .map((c) => c.trim().toLowerCase())
      .filter((c) => c.length > 0);

    const scores: PatrolCandidateScore[] = [];

    for (const team of params.teams) {
      if (team.divisionId !== params.incident.divisionId) {
        scores.push(
          this.buildDisqualifiedScore(
            team,
            `Responder belongs to division ${team.divisionId}, expected ${params.incident.divisionId}`,
          ),
        );
        continue;
      }

      if (team.status === 'offline' || team.status === 'unavailable' || !this.eligibleStatuses.has(team.status)) {
        scores.push(
          this.buildDisqualifiedScore(team, `Responder operational status is '${team.status}'`),
        );
        continue;
      }

      if (!team.activeDuty) {
        scores.push(this.buildDisqualifiedScore(team, 'Responder is not currently on active duty'));
        continue;
      }

      if (team.maxWorkload <= 0 || team.activeAssignmentCount >= team.maxWorkload) {
        scores.push(
          this.buildDisqualifiedScore(
            team,
            `Maximum active workload reached (${team.activeAssignmentCount}/${team.maxWorkload})`,
          ),
        );
        continue;
      }

      const locationResolution = this.resolveLocation(
        team,
        locationsByResponder.get(team.id),
        nowMs,
      );

      if (!locationResolution.point) {
        scores.push(
          this.buildDisqualifiedScore(
            team,
            'No live or known location available',
            locationResolution.hadStaleLiveGps ? locationResolution.reasons : [],
          ),
        );
        continue;
      }

      const route = await this.routingProvider.estimateRoute({
        origin: locationResolution.point,
        destination: params.incident.location,
        activeObstructions: params.obstructions ?? [],
      });

      const estimatedTravelMinutes = Math.max(
        0,
        Math.round((route.durationSeconds / 60) * 10) / 10,
      );

      const reasons: string[] = [...locationResolution.reasons];

      // 1. Distance / ETA component (0..45)
      const etaScore = 45 / (1 + estimatedTravelMinutes / 20);
      reasons.push(
        `Estimated travel ${estimatedTravelMinutes} min (${Math.round(route.distanceMeters)}m) — ${route.label}`,
      );

      // 2. Workload headroom & status component (0..25)
      const headroomRatio = (team.maxWorkload - team.activeAssignmentCount) / team.maxWorkload;
      const workloadScore = 15 * headroomRatio + (STATUS_BONUS[team.status] ?? 0);
      reasons.push(
        `Status '${team.status}' with workload ${team.activeAssignmentCount}/${team.maxWorkload}`,
      );

      // 3. Capability match component (0..20)
      let capabilityScore = 20;
      if (requiredCaps.length > 0) {
        const teamCapSet = new Set(team.capabilities.map((c) => c.trim().toLowerCase()));
        const matched = requiredCaps.filter((cap) => teamCapSet.has(cap));
        const missing = requiredCaps.filter((cap) => !teamCapSet.has(cap));
        capabilityScore = 20 * (matched.length / requiredCaps.length);
        if (missing.length === 0) {
          reasons.push(`Matches all required capabilities (${matched.join(', ')})`);
        } else {
          reasons.push(
            `Matches ${matched.length}/${requiredCaps.length} required capabilities; missing: ${missing.join(', ')}`,
          );
        }
      }

      // 4. Route feasibility & obstruction penalty (+10 if clear, -20 if obstructed)
      let routeScore = 10;
      if (!route.routeFeasible || route.obstructedByIds.length > 0) {
        routeScore = -20;
        reasons.push(
          `Route obstructed by ${route.obstructedByIds.length} active road obstruction(s): ${route.obstructedByIds.join(', ')}`,
        );
      } else {
        reasons.push('Route clear of known active road obstructions');
      }

      const rawTotal = etaScore + workloadScore + capabilityScore + routeScore;
      const suitabilityScore = Math.max(0, Math.min(100, Math.round(rawTotal)));

      scores.push({
        responderId: team.id,
        teamName: team.teamName,
        divisionId: team.divisionId,
        status: team.status,
        eligible: true,
        suitabilityScore,
        distanceMeters: route.distanceMeters,
        estimatedTravelMinutes,
        isStraightLineApprox: route.isStraightLineApprox,
        distanceLabel: route.label,
        routeFeasible: route.routeFeasible,
        obstructedByIds: route.obstructedByIds,
        activeAssignmentCount: team.activeAssignmentCount,
        maxWorkload: team.maxWorkload,
        reasons,
      });
    }

    scores.sort((a, b) => {
      if (a.eligible !== b.eligible) {
        return a.eligible ? -1 : 1;
      }
      if (b.suitabilityScore !== a.suitabilityScore) {
        return b.suitabilityScore - a.suitabilityScore;
      }
      if (a.distanceMeters !== b.distanceMeters) {
        return a.distanceMeters - b.distanceMeters;
      }
      return a.responderId.localeCompare(b.responderId);
    });

    return scores;
  }
}
