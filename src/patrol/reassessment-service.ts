import crypto from 'node:crypto';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../config/logger';
import { type AiPlanEventPayload, roomName } from '../contracts/events.contract';
import type {
  GeospatialRepositoryPort,
  IncidentRecord,
  PersistencePort,
  RoadObstructionRecord,
} from '../contracts/persistence.contract';
import type { OperationalStateStore } from '../contracts/redis.contract';
import type { PatrolSuitabilityEngine } from './suitability-engine';

export interface PatrolReassessmentServiceDeps {
  persistence: PersistencePort;
  geospatialRepo: GeospatialRepositoryPort;
  stateStore: OperationalStateStore;
  suitabilityEngine: PatrolSuitabilityEngine;
  onPlanRevised: (params: {
    eventName: 'ai:plan:revised';
    rooms: string[];
    payload: AiPlanEventPayload;
  }) => Promise<void> | void;
  obstructionSearchRadiusMeters?: number;
  affectedIncidentSearchRadiusMeters?: number;
  maxRecommendedCandidates?: number;
  logger?: Logger;
  now?: () => Date;
}

const TERMINAL_INCIDENT_STATUSES = new Set<IncidentRecord['status']>(['resolved', 'false_alarm']);
const ACTIVE_REASSESSABLE_STATUSES = new Set<IncidentRecord['status']>([
  'verified',
  'assigned',
  'in_progress',
]);

export class PatrolReassessmentService {
  private readonly persistence: PersistencePort;
  private readonly geospatialRepo: GeospatialRepositoryPort;
  private readonly stateStore: OperationalStateStore;
  private readonly suitabilityEngine: PatrolSuitabilityEngine;
  private readonly onPlanRevised: PatrolReassessmentServiceDeps['onPlanRevised'];
  private readonly obstructionSearchRadiusMeters: number;
  private readonly affectedIncidentSearchRadiusMeters: number;
  private readonly maxRecommendedCandidates: number;
  private readonly logger: Logger;
  private readonly now: () => Date;

  constructor(deps: PatrolReassessmentServiceDeps) {
    this.persistence = deps.persistence;
    this.geospatialRepo = deps.geospatialRepo;
    this.stateStore = deps.stateStore;
    this.suitabilityEngine = deps.suitabilityEngine;
    this.onPlanRevised = deps.onPlanRevised;
    this.obstructionSearchRadiusMeters = deps.obstructionSearchRadiusMeters ?? 50_000;
    this.affectedIncidentSearchRadiusMeters = deps.affectedIncidentSearchRadiusMeters ?? 25_000;
    this.maxRecommendedCandidates = deps.maxRecommendedCandidates ?? 5;
    this.logger = deps.logger ?? defaultLogger;
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * Recalculates ranked patrol candidates for an incident and emits an advisory `ai:plan:revised`
   * recommendation with `requiresOfficerApproval: true`. Never approves or creates assignments.
   */
  async reassessIncident(params: {
    incidentId: string;
    triggerReason: string;
    requiredCapabilities?: string[];
  }): Promise<AiPlanEventPayload | null> {
    const incident = await this.persistence.getIncidentById(params.incidentId);
    if (!incident) {
      this.logger.debug({ incidentId: params.incidentId }, 'Skipping reassessment: incident not found');
      return null;
    }

    if (
      TERMINAL_INCIDENT_STATUSES.has(incident.status) ||
      incident.verificationStatus === 'rejected'
    ) {
      this.logger.debug(
        { incidentId: incident.id, status: incident.status },
        'Skipping reassessment: incident is terminal or rejected',
      );
      return null;
    }

    const [teams, latestLocations, obstructions] = await Promise.all([
      this.geospatialRepo.findDivisionTeams(incident.divisionId),
      this.stateStore.listLatestLocationsForDivision(incident.divisionId),
      this.geospatialRepo.findActiveObstructionsNear({
        divisionId: incident.divisionId,
        point: incident.location,
        radiusMeters: this.obstructionSearchRadiusMeters,
      }),
    ]);

    const ranked = await this.suitabilityEngine.rankCandidates({
      incident,
      teams,
      latestLocations,
      obstructions,
      requiredCapabilities: params.requiredCapabilities,
    });

    const recommendedCandidates = ranked
      .filter((candidate) => candidate.eligible)
      .slice(0, this.maxRecommendedCandidates)
      .map((candidate) => ({
        responderId: candidate.responderId,
        teamName: candidate.teamName,
        suitabilityScore: candidate.suitabilityScore,
        distanceMeters: candidate.distanceMeters,
        estimatedTravelMinutes: candidate.estimatedTravelMinutes,
        isStraightLineApprox: candidate.isStraightLineApprox,
        reasons: candidate.reasons,
      }));

    const payload: AiPlanEventPayload = {
      eventId: crypto.randomUUID(),
      timestamp: this.now().toISOString(),
      planId: crypto.randomUUID(),
      incidentId: incident.id,
      divisionId: incident.divisionId,
      requiresOfficerApproval: true,
      triggerReason: params.triggerReason,
      recommendedCandidates,
    };

    const rooms = [roomName.division(incident.divisionId), roomName.incident(incident.id)];
    await this.onPlanRevised({
      eventName: 'ai:plan:revised',
      rooms,
      payload,
    });

    return payload;
  }

  /**
   * Reassesses active incidents potentially impacted by a newly reported road obstruction.
   */
  async handleObstructionReported(obstruction: RoadObstructionRecord): Promise<AiPlanEventPayload[]> {
    const nearbyIncidents = await this.geospatialRepo.findIncidentsInRadius({
      point: obstruction.location,
      radiusMeters: Math.max(this.affectedIncidentSearchRadiusMeters, obstruction.radiusMeters),
      divisionId: obstruction.divisionId,
      statuses: ['reported', 'verified', 'assigned', 'in_progress'],
    });

    const incidentsById = new Map<string, IncidentRecord>();
    for (const inc of nearbyIncidents) {
      if (inc.verificationStatus !== 'rejected') {
        incidentsById.set(inc.id, inc);
      }
    }

    if (obstruction.incidentId && !incidentsById.has(obstruction.incidentId)) {
      const explicitIncident = await this.persistence.getIncidentById(obstruction.incidentId);
      if (
        explicitIncident &&
        explicitIncident.divisionId === obstruction.divisionId &&
        !TERMINAL_INCIDENT_STATUSES.has(explicitIncident.status) &&
        explicitIncident.verificationStatus !== 'rejected'
      ) {
        incidentsById.set(explicitIncident.id, explicitIncident);
      }
    }

    const triggerReason = `Road obstruction reported (${obstruction.severity}): ${obstruction.description}`;
    const plans: AiPlanEventPayload[] = [];

    for (const incident of incidentsById.values()) {
      const plan = await this.reassessIncident({
        incidentId: incident.id,
        triggerReason,
      });
      if (plan) {
        plans.push(plan);
      }
    }

    return plans;
  }

  /**
   * Reassesses active division incidents when a responder becomes unavailable, offline,
   * has stale GPS, or otherwise changes dispatch eligibility.
   */
  async handleResponderStateChange(params: {
    divisionId: string;
    responderId: string;
    triggerReason: string;
  }): Promise<AiPlanEventPayload[]> {
    const snapshot = await this.geospatialRepo.findMapSnapshot(params.divisionId, true);
    const activeIncidents = snapshot.incidents.filter(
      (inc) =>
        ACTIVE_REASSESSABLE_STATUSES.has(inc.status) && inc.verificationStatus !== 'rejected',
    );

    const plans: AiPlanEventPayload[] = [];
    for (const incident of activeIncidents) {
      const plan = await this.reassessIncident({
        incidentId: incident.id,
        triggerReason: params.triggerReason,
      });
      if (plan) {
        plans.push(plan);
      }
    }

    return plans;
  }

  async handleIncidentVerified(
    incidentId: string,
    requiredCapabilities?: string[],
  ): Promise<AiPlanEventPayload | null> {
    return this.reassessIncident({
      incidentId,
      triggerReason: 'Incident verified by officer; advisory patrol ranking generated',
      requiredCapabilities,
    });
  }

  async handleAssignmentRejected(params: {
    incidentId: string;
    responderId: string;
    reason: string;
    requiredCapabilities?: string[];
  }): Promise<AiPlanEventPayload | null> {
    return this.reassessIncident({
      incidentId: params.incidentId,
      triggerReason: `Assignment rejected by responder ${params.responderId}: ${params.reason}`,
      requiredCapabilities: params.requiredCapabilities,
    });
  }

  async handleStaleGps(params: {
    divisionId: string;
    responderId: string;
    ageSeconds: number;
  }): Promise<AiPlanEventPayload[]> {
    return this.handleResponderStateChange({
      divisionId: params.divisionId,
      responderId: params.responderId,
      triggerReason: `Responder ${params.responderId} GPS telemetry is stale (${params.ageSeconds}s old)`,
    });
  }
}
