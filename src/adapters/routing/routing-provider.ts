import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env';
import { logger as defaultLogger } from '../../config/logger';
import { haversineDistanceMeters, toRadians } from '../../contracts/geo-math';
import type { GeoPoint, RoadObstructionRecord } from '../../contracts/persistence.contract';
import type {
  RouteEstimateRequest,
  RouteEstimateResult,
  RoutingProvider,
} from '../../contracts/routing.contract';

const EARTH_RADIUS_METERS = 6_371_000;

export const STRAIGHT_LINE_ROUTE_LABEL =
  'Approximate straight-line distance (no external road routing API configured)';

/**
 * Computes minimum distance in meters from an obstruction center to the line segment [origin, destination].
 * Uses local tangent-plane projection to find the closest parameter t in [0, 1], then evaluates
 * WGS84 Haversine distance from that interpolated segment point to the obstruction center.
 */
export function pointToSegmentDistanceMeters(
  point: GeoPoint,
  segmentStart: GeoPoint,
  segmentEnd: GeoPoint,
): number {
  const refLatRad = toRadians((segmentStart.latitude + segmentEnd.latitude) / 2);
  const cosLat = Math.max(0.01, Math.cos(refLatRad));

  const dx = toRadians(segmentEnd.longitude - segmentStart.longitude) * EARTH_RADIUS_METERS * cosLat;
  const dy = toRadians(segmentEnd.latitude - segmentStart.latitude) * EARTH_RADIUS_METERS;
  const lenSq = dx * dx + dy * dy;

  if (lenSq <= 1e-6) {
    return haversineDistanceMeters(point, segmentStart);
  }

  const px = toRadians(point.longitude - segmentStart.longitude) * EARTH_RADIUS_METERS * cosLat;
  const py = toRadians(point.latitude - segmentStart.latitude) * EARTH_RADIUS_METERS;

  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  const closestPoint: GeoPoint = {
    latitude: segmentStart.latitude + t * (segmentEnd.latitude - segmentStart.latitude),
    longitude: segmentStart.longitude + t * (segmentEnd.longitude - segmentStart.longitude),
  };

  return haversineDistanceMeters(point, closestPoint);
}

/**
 * Finds active road obstructions whose radius intersects the route corridor segment.
 */
export function findSegmentObstructions(
  origin: GeoPoint,
  destination: GeoPoint,
  activeObstructions: RoadObstructionRecord[] = [],
): string[] {
  const obstructingIds: string[] = [];

  for (const obstruction of activeObstructions) {
    if (!obstruction.isActive) continue;
    const distance = pointToSegmentDistanceMeters(obstruction.location, origin, destination);
    if (distance <= obstruction.radiusMeters) {
      obstructingIds.push(obstruction.id);
    }
  }

  return obstructingIds;
}

export interface StraightLineRoutingProviderOptions {
  assumedSpeedKmh?: number;
}

export class StraightLineRoutingProvider implements RoutingProvider {
  private readonly assumedSpeedKmh: number;

  constructor(options: StraightLineRoutingProviderOptions = {}) {
    this.assumedSpeedKmh = options.assumedSpeedKmh ?? 35;
    if (!Number.isFinite(this.assumedSpeedKmh) || this.assumedSpeedKmh <= 0) {
      throw new Error('StraightLineRoutingProvider requires a positive assumedSpeedKmh.');
    }
  }

  async estimateRoute(request: RouteEstimateRequest): Promise<RouteEstimateResult> {
    const rawDistance = haversineDistanceMeters(request.origin, request.destination);
    const distanceMeters = Number(rawDistance.toFixed(2));
    const speedMps = (this.assumedSpeedKmh * 1000) / 3600;
    const durationSeconds = distanceMeters === 0 ? 0 : Math.round(distanceMeters / speedMps);
    const obstructedByIds = findSegmentObstructions(
      request.origin,
      request.destination,
      request.activeObstructions,
    );

    return {
      distanceMeters,
      durationSeconds,
      isStraightLineApprox: true,
      providerName: 'straight_line',
      label: STRAIGHT_LINE_ROUTE_LABEL,
      obstructedByIds,
      routeFeasible: obstructedByIds.length === 0,
    };
  }
}

export interface OsrmRoutingProviderOptions {
  baseUrl: string;
  fallbackSpeedKmh?: number;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  logger?: Logger;
}

interface OsrmRouteApiResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
  }>;
}

export class OsrmRoutingProvider implements RoutingProvider {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly logger: Logger;
  private readonly fallbackProvider: StraightLineRoutingProvider;

  constructor(options: OsrmRoutingProviderOptions) {
    if (!options.baseUrl) {
      throw new Error('OsrmRoutingProvider requires a non-empty baseUrl.');
    }
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.fetchFn = options.fetchFn ?? fetch;
    this.logger = options.logger ?? defaultLogger;
    this.fallbackProvider = new StraightLineRoutingProvider({
      assumedSpeedKmh: options.fallbackSpeedKmh ?? 35,
    });
  }

  async estimateRoute(request: RouteEstimateRequest): Promise<RouteEstimateResult> {
    const { origin, destination } = request;
    const url = `${this.baseUrl}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=false`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        this.logger.warn(
          { status: response.status, url },
          'OSRM routing request failed; falling back to straight-line approximation.',
        );
        return this.fallbackProvider.estimateRoute(request);
      }

      const data = (await response.json()) as OsrmRouteApiResponse;
      const primaryRoute = data.routes?.[0];
      if (
        data.code !== 'Ok' ||
        !primaryRoute ||
        typeof primaryRoute.distance !== 'number' ||
        !Number.isFinite(primaryRoute.distance) ||
        primaryRoute.distance < 0 ||
        typeof primaryRoute.duration !== 'number' ||
        !Number.isFinite(primaryRoute.duration) ||
        primaryRoute.duration < 0
      ) {
        this.logger.warn(
          { code: data.code, url },
          'OSRM returned no valid route; falling back to straight-line approximation.',
        );
        return this.fallbackProvider.estimateRoute(request);
      }

      const obstructedByIds = findSegmentObstructions(
        origin,
        destination,
        request.activeObstructions,
      );

      return {
        distanceMeters: Number(primaryRoute.distance.toFixed(2)),
        durationSeconds: Math.round(primaryRoute.duration),
        isStraightLineApprox: false,
        providerName: 'osrm',
        label: 'OSRM road network routing',
        obstructedByIds,
        routeFeasible: obstructedByIds.length === 0,
      };
    } catch (error) {
      this.logger.warn(
        { err: error, url },
        'OSRM routing error/timeout; falling back to straight-line approximation.',
      );
      return this.fallbackProvider.estimateRoute(request);
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createRoutingProvider(env: AppEnv, logger: Logger = defaultLogger): RoutingProvider {
  if (env.ROUTING_PROVIDER_MODE === 'osrm' && env.ROUTING_BASE_URL) {
    return new OsrmRoutingProvider({
      baseUrl: env.ROUTING_BASE_URL,
      fallbackSpeedKmh: env.ROUTING_ASSUMED_SPEED_KMH,
      logger,
    });
  }

  return new StraightLineRoutingProvider({
    assumedSpeedKmh: env.ROUTING_ASSUMED_SPEED_KMH,
  });
}
