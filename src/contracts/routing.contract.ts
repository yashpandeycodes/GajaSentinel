import type { GeoPoint, RoadObstructionRecord } from './persistence.contract';

export interface RouteEstimateRequest {
  origin: GeoPoint;
  destination: GeoPoint;
  activeObstructions?: RoadObstructionRecord[];
}

export interface RouteEstimateResult {
  distanceMeters: number;
  durationSeconds: number;
  /**
   * True when no external road routing API (e.g. OSRM/Mapbox) is configured
   * and straight-line Haversine/PostGIS approximation is used.
   */
  isStraightLineApprox: boolean;
  providerName: string;
  label: string;
  obstructedByIds: string[];
  routeFeasible: boolean;
}

/**
 * Abstraction for external road routing providers (OSRM, Google Maps, Mapbox).
 * Straight-line fallback MUST clearly mark `isStraightLineApprox: true`.
 */
export interface RoutingProvider {
  estimateRoute(request: RouteEstimateRequest): Promise<RouteEstimateResult>;
}
