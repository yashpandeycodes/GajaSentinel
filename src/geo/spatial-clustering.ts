import crypto from 'node:crypto';
import type { AppEnv } from '../config/env';
import type { IncidentClusterUpdatedPayload } from '../contracts/events.contract';
import type {
  GeoPoint,
  GeospatialRepositoryPort,
  IncidentClusterRecord,
  IncidentRecord,
} from '../contracts/persistence.contract';

export interface SpatialClusteringConfig {
  radiusMeters: number;
  windowMinutes: number;
  minIncidentsForCluster: number;
  requireVerifiedForCorroboration: boolean;
  minVerifiedForCorroboration: number;
  includeResolved?: boolean;
}

export interface SpatialClusterResult {
  cluster: IncidentClusterRecord;
  payload: IncidentClusterUpdatedPayload;
}

export const DEFAULT_SPATIAL_CLUSTERING_CONFIG: SpatialClusteringConfig = {
  radiusMeters: 2000,
  windowMinutes: 120,
  minIncidentsForCluster: 2,
  requireVerifiedForCorroboration: true,
  minVerifiedForCorroboration: 1,
  includeResolved: false,
};

export function createSpatialClusteringConfigFromEnv(
  env: Pick<AppEnv, 'GEO_CLUSTER_RADIUS_METERS' | 'GEO_CLUSTER_WINDOW_MINUTES'>,
  overrides: Partial<SpatialClusteringConfig> = {},
): SpatialClusteringConfig {
  return {
    ...DEFAULT_SPATIAL_CLUSTERING_CONFIG,
    radiusMeters: env.GEO_CLUSTER_RADIUS_METERS,
    windowMinutes: env.GEO_CLUSTER_WINDOW_MINUTES,
    ...overrides,
  };
}

function isEligibleForClustering(incident: IncidentRecord, includeResolved: boolean): boolean {
  if (incident.status === 'false_alarm') return false;
  if (incident.verificationStatus === 'rejected') return false;
  if (!includeResolved && incident.status === 'resolved') return false;
  return true;
}

function computeCentroid(incidents: IncidentRecord[]): GeoPoint {
  const count = incidents.length;
  let latSum = 0;
  let lngSum = 0;

  for (const inc of incidents) {
    latSum += inc.location.latitude;
    lngSum += inc.location.longitude;
  }

  return {
    latitude: Number((latSum / count).toFixed(6)),
    longitude: Number((lngSum / count).toFixed(6)),
  };
}

function deriveClusterId(divisionId: string, sortedIncidents: IncidentRecord[]): string {
  const existingClusterId = sortedIncidents.find((inc) => Boolean(inc.clusterId))?.clusterId;
  if (existingClusterId) {
    return existingClusterId;
  }

  const digest = crypto
    .createHash('sha256')
    .update(`${divisionId}:${sortedIncidents.map((inc) => inc.id).join(',')}`)
    .digest('hex')
    .slice(0, 12);
  return `cluster-${divisionId}-${digest}`;
}

/**
 * Spatial-temporal incident clustering service.
 *
 * Groups nearby active sightings/incidents within a configurable radius and time window.
 * Unverified citizen reports NEVER become corroborated elephant movement on their own:
 * `status: 'corroborated'` is only assigned when verified incident count meets the threshold.
 */
export class SpatialClusteringService {
  private readonly config: SpatialClusteringConfig;

  constructor(
    private readonly geoRepo: GeospatialRepositoryPort,
    config: Partial<SpatialClusteringConfig> = {},
  ) {
    this.config = {
      ...DEFAULT_SPATIAL_CLUSTERING_CONFIG,
      ...config,
    };
  }

  getConfig(): SpatialClusteringConfig {
    return { ...this.config };
  }

  async evaluateCluster(params: {
    divisionId: string;
    point: GeoPoint;
    anchorIncident?: IncidentRecord;
    referenceTimeIso?: string;
    clusterId?: string;
  }): Promise<SpatialClusterResult | null> {
    const referenceMs = params.referenceTimeIso
      ? Date.parse(params.referenceTimeIso)
      : Date.now();
    const effectiveRefMs = Number.isFinite(referenceMs) ? referenceMs : Date.now();
    const windowMs = this.config.windowMinutes * 60_000;
    const sinceMs = effectiveRefMs - windowMs;
    const sinceIso = new Date(sinceMs).toISOString();
    const includeResolved = Boolean(this.config.includeResolved);

    const allowedStatuses: IncidentRecord['status'][] = includeResolved
      ? ['reported', 'verified', 'assigned', 'in_progress', 'resolved']
      : ['reported', 'verified', 'assigned', 'in_progress'];

    const nearby = await this.geoRepo.findIncidentsInRadius({
      point: params.point,
      radiusMeters: this.config.radiusMeters,
      divisionId: params.divisionId,
      statuses: allowedStatuses,
      sinceIso,
    });

    const byId = new Map<string, IncidentRecord>();
    for (const inc of nearby) {
      if (!isEligibleForClustering(inc, includeResolved)) continue;
      const reportedMs = Date.parse(inc.reportedAt);
      if (Number.isFinite(reportedMs) && reportedMs < sinceMs) continue;
      byId.set(inc.id, inc);
    }

    if (
      params.anchorIncident &&
      params.anchorIncident.divisionId === params.divisionId &&
      isEligibleForClustering(params.anchorIncident, includeResolved)
    ) {
      const anchorReportedMs = Date.parse(params.anchorIncident.reportedAt);
      if (!Number.isFinite(anchorReportedMs) || anchorReportedMs >= sinceMs) {
        byId.set(params.anchorIncident.id, params.anchorIncident);
      }
    }

    const eligible = Array.from(byId.values()).sort((a, b) => {
      const timeDiff = Date.parse(a.reportedAt) - Date.parse(b.reportedAt);
      return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id);
    });

    if (eligible.length < this.config.minIncidentsForCluster) {
      return null;
    }

    const verifiedCount = eligible.filter(
      (inc) => inc.verificationStatus === 'verified',
    ).length;

    const minVerifiedThreshold = this.config.requireVerifiedForCorroboration
      ? Math.max(1, this.config.minVerifiedForCorroboration)
      : this.config.minVerifiedForCorroboration;

    // Unverified reports alone never become corroborated elephant movement
    const status: IncidentClusterRecord['status'] =
      verifiedCount >= minVerifiedThreshold ? 'corroborated' : 'advisory';

    const centroid = computeCentroid(eligible);
    const incidentIds = eligible.map((inc) => inc.id);
    const clusterId = params.clusterId ?? deriveClusterId(params.divisionId, eligible);
    const windowStart = eligible[0].reportedAt;
    const windowEnd = eligible[eligible.length - 1].reportedAt;
    const nowIso = new Date(effectiveRefMs).toISOString();

    const cluster: IncidentClusterRecord = {
      id: clusterId,
      divisionId: params.divisionId,
      centroid,
      radiusMeters: this.config.radiusMeters,
      incidentCount: eligible.length,
      verifiedCount,
      status,
      windowStart,
      windowEnd,
      incidentIds,
    };

    const advisoryNote =
      status === 'corroborated'
        ? `Corroborated cluster (${verifiedCount} verified of ${eligible.length} active reports within ${this.config.radiusMeters}m). Officer review recommended.`
        : `Advisory unverified cluster (${eligible.length} unverified reports within ${this.config.radiusMeters}m). Requires officer verification before confirming elephant movement.`;

    const payload: IncidentClusterUpdatedPayload = {
      eventId: `clu-${crypto.randomUUID()}`,
      timestamp: nowIso,
      clusterId,
      divisionId: params.divisionId,
      status,
      centroid,
      radiusMeters: this.config.radiusMeters,
      incidentCount: eligible.length,
      verifiedCount,
      incidentIds,
      advisoryNote,
    };

    return { cluster, payload };
  }
}
