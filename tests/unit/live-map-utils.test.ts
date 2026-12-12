import { describe, expect, it } from "vitest";
import {
  buildMergedMapIncidents,
  computeViewportBounds,
  DEFAULT_MAP_FILTERS,
  formatTelemetryAge,
  isValidCoordinate,
  matchesIncidentFilters,
  normalizeIncidentRisk,
  parseCoordinatesLabel,
  projectCoordinate,
} from "@/lib/geo/live-map-utils";
import { DEMO_INCIDENTS } from "@/data/mock/operations-data";

describe("live-map-utils", () => {
  it("validates geographic coordinates and rejects null-island / out-of-range pairs", () => {
    expect(isValidCoordinate(20.84, 85.11)).toBe(true);
    expect(isValidCoordinate(0, 0)).toBe(false);
    expect(isValidCoordinate(95, 85)).toBe(false);
    expect(isValidCoordinate(20, 185)).toBe(false);
    expect(isValidCoordinate(Number.NaN, 85)).toBe(false);
    expect(isValidCoordinate(null, 85)).toBe(false);
  });

  it("parses formatted sector coordinate labels cleanly", () => {
    expect(parseCoordinatesLabel("20.84° N, 85.11° E (sector ref)")).toEqual({
      latitude: 20.84,
      longitude: 85.11,
    });
    expect(parseCoordinatesLabel("12.50 S, 44.10 W")).toEqual({
      latitude: -12.5,
      longitude: -44.1,
    });
    expect(parseCoordinatesLabel("No coordinates available")).toBeNull();
  });

  it("normalizes backend risk levels without dropping unknown states", () => {
    expect(normalizeIncidentRisk("critical")).toBe("CRITICAL");
    expect(normalizeIncidentRisk("MEDIUM")).toBe("MODERATE");
    expect(normalizeIncidentRisk("MODERATE")).toBe("MODERATE");
    expect(normalizeIncidentRisk("low")).toBe("LOW");
    expect(normalizeIncidentRisk("unknown_value")).toBe("UNASSESSED");
  });

  it("computes bounded projection percentages safely inside viewport", () => {
    const bounds = computeViewportBounds([
      { latitude: 20.77, longitude: 85.07 },
      { latitude: 20.89, longitude: 85.16 },
    ]);
    const p1 = projectCoordinate(20.77, 85.07, bounds);
    const p2 = projectCoordinate(20.89, 85.16, bounds);
    expect(p1.xPercent).toBeGreaterThanOrEqual(7);
    expect(p2.xPercent).toBeLessThanOrEqual(93);
    expect(p1.yPercent).toBeGreaterThan(p2.yPercent);
  });

  it("preserves incidents without GPS fixes in merged demo incidents and filters accurately", () => {
    const merged = buildMergedMapIncidents({
      snapshotIncidents: [],
      operationsIncidents: DEMO_INCIDENTS,
      isDemoData: true,
    });
    const withoutGps = merged.filter((m) => !m.hasValidCoords);
    expect(withoutGps.length).toBeGreaterThan(0);

    const criticalOnly = merged.filter((m) =>
      matchesIncidentFilters(m, {
        ...DEFAULT_MAP_FILTERS,
        priority: "CRITICAL",
      }),
    );
    expect(criticalOnly.every((m) => m.priority === "CRITICAL")).toBe(true);
  });

  it("flags telemetry older than 10 minutes as stale", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(formatTelemetryAge("2026-12-12T11:57:00Z", now)).toEqual({
      label: "3m ago",
      isStale: false,
    });
    expect(formatTelemetryAge("2026-12-12T11:30:00Z", now)).toEqual({
      label: "30m ago",
      isStale: true,
    });
  });
});
