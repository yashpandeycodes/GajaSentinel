import { fuzzGeoPoint } from '../contracts/geo-math';
import type { GeoPoint } from '../contracts/persistence.contract';

export const DEFAULT_PUBLIC_FUZZ_RADIUS_METERS = 750;

export type LocationAudience = 'citizen' | 'officer' | 'responder' | 'admin';

export interface PublicLocationView {
  latitude: number;
  longitude: number;
  isApproximate: boolean;
  fuzzRadiusMeters?: number;
}

/**
 * Deterministically coarsens a sensitive wildlife sighting/incident coordinate
 * so exact elephant locations are not exposed on public citizen-facing views.
 */
export function fuzzLocationForCitizen(
  point: GeoPoint,
  seedKey: string,
  fuzzRadiusMeters: number = DEFAULT_PUBLIC_FUZZ_RADIUS_METERS,
): PublicLocationView {
  const safeRadius = Math.max(0, fuzzRadiusMeters);
  if (safeRadius === 0) {
    return {
      latitude: point.latitude,
      longitude: point.longitude,
      isApproximate: false,
    };
  }

  const fuzzed = fuzzGeoPoint(point, safeRadius, seedKey);
  return {
    latitude: fuzzed.latitude,
    longitude: fuzzed.longitude,
    isApproximate: true,
    fuzzRadiusMeters: safeRadius,
  };
}

/**
 * Formats an incident/sighting location according to the caller's role:
 * - officers/responders/admins receive exact coordinates
 * - citizens receive a precomputed publicLocation or deterministically fuzzed coordinates
 */
export function formatLocationForAudience(
  exactLocation: GeoPoint,
  options: {
    audience: LocationAudience;
    seedKey: string;
    fuzzRadiusMeters?: number;
    precomputedPublicLocation?: GeoPoint;
  },
): PublicLocationView {
  if (options.audience !== 'citizen') {
    return {
      latitude: exactLocation.latitude,
      longitude: exactLocation.longitude,
      isApproximate: false,
    };
  }

  const radius = Math.max(0, options.fuzzRadiusMeters ?? DEFAULT_PUBLIC_FUZZ_RADIUS_METERS);
  if (options.precomputedPublicLocation) {
    return {
      latitude: options.precomputedPublicLocation.latitude,
      longitude: options.precomputedPublicLocation.longitude,
      isApproximate: true,
      fuzzRadiusMeters: radius > 0 ? radius : undefined,
    };
  }

  return fuzzLocationForCitizen(exactLocation, options.seedKey, radius);
}

/**
 * Injectable service wrapper for citizen coordinate privacy fuzzing.
 */
export class PrivacyFuzzingService {
  private readonly defaultRadiusMeters: number;

  constructor(defaultRadiusMeters: number = DEFAULT_PUBLIC_FUZZ_RADIUS_METERS) {
    this.defaultRadiusMeters = Math.max(0, defaultRadiusMeters);
  }

  fuzzForCitizen(point: GeoPoint, seedKey: string, overrideRadiusMeters?: number): PublicLocationView {
    return fuzzLocationForCitizen(point, seedKey, overrideRadiusMeters ?? this.defaultRadiusMeters);
  }

  formatForAudience(
    exactLocation: GeoPoint,
    audience: LocationAudience,
    seedKey: string,
    precomputedPublicLocation?: GeoPoint,
  ): PublicLocationView {
    return formatLocationForAudience(exactLocation, {
      audience,
      seedKey,
      fuzzRadiusMeters: this.defaultRadiusMeters,
      precomputedPublicLocation,
    });
  }
}
