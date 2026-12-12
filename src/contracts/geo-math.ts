import crypto from 'node:crypto';
import type { GeoPoint } from './persistence.contract';

const EARTH_RADIUS_METERS = 6_371_000;

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle WGS84 approximate distance in meters using the Haversine formula.
 * Note: This is straight-line distance, NOT road travel distance.
 */
export function haversineDistanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Ray-casting point-in-polygon check in WGS84 [lng, lat] coordinates for local/fallback checks.
 * PostGIS ST_Covers / ST_Contains remains authoritative for persisted polygon queries.
 */
export function pointInPolygonRing(point: GeoPoint, ring: Array<[number, number]>): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  const x = point.longitude;
  const y = point.latitude;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }

  return inside;
}

/**
 * Deterministically coarsens/fuzzes sensitive wildlife coordinates for citizen-facing maps
 * so exact elephant locations cannot be exploited by poachers or crowds.
 */
export function fuzzGeoPoint(point: GeoPoint, fuzzRadiusMeters: number, seedKey: string): GeoPoint {
  if (fuzzRadiusMeters <= 0) {
    return { latitude: point.latitude, longitude: point.longitude };
  }

  const hash = crypto.createHash('sha256').update(seedKey).digest();
  const angleRatio = hash.readUInt32BE(0) / 0xffffffff;
  const distRatio = 0.35 + 0.65 * (hash.readUInt32BE(4) / 0xffffffff);

  const bearing = angleRatio * 2 * Math.PI;
  const offsetMeters = fuzzRadiusMeters * distRatio;

  const dLat = (offsetMeters * Math.cos(bearing)) / EARTH_RADIUS_METERS;
  const dLng =
    (offsetMeters * Math.sin(bearing)) /
    (EARTH_RADIUS_METERS * Math.max(0.1, Math.cos(toRadians(point.latitude))));

  const lat = Math.max(-90, Math.min(90, point.latitude + (dLat * 180) / Math.PI));
  const lng = Math.max(-180, Math.min(180, point.longitude + (dLng * 180) / Math.PI));

  return {
    latitude: Number(lat.toFixed(5)),
    longitude: Number(lng.toFixed(5)),
  };
}
