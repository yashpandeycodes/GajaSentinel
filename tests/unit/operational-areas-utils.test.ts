import { describe, expect, it } from "vitest";
import { DEMO_INCIDENTS, DEMO_RESPONDERS } from "@/data/mock/operations-data";
import {
  buildOperationalAreaDirectory,
  DEFAULT_AREA_FILTERS,
  filterOperationalAreas,
} from "@/lib/admin/operational-areas-utils";
import type { GeoSnapshotPayload } from "@/lib/geo/live-map-utils";

describe("operational-areas-utils", () => {
  it("builds live directory from authorized snapshot and admin user records", () => {
    const snapshot: GeoSnapshotPayload = {
      success: true,
      divisionId: "Odisha Forest Division",
      realtimeConnected: true,
      incidents: [
        {
          id: "inc-1",
          title: "Corridor sighting",
          riskLevel: "HIGH",
          status: "OPEN",
          latitude: 20.84,
          longitude: 85.11,
        },
      ],
      responders: [
        {
          id: "r-1",
          unitCode: "R-01",
          status: "AVAILABLE",
          latitude: 20.83,
          longitude: 85.1,
        },
      ],
      geofences: [
        {
          id: "gf-1",
          name: "Kapilas Buffer",
          divisionId: "Odisha Forest Division",
          zoneType: "village_buffer",
          fenceKind: "circle",
          center: { latitude: 20.82, longitude: 85.12 },
          radiusMeters: 2000,
        },
      ],
      villages: [
        {
          id: "vil-1",
          name: "Mahulia",
          divisionId: "Odisha Forest Division",
          population: 1450,
          distanceMeters: 1200,
          center: { latitude: 20.81, longitude: 85.13 },
        },
      ],
      clusters: [],
      timestamp: "2026-12-12T12:00:00Z",
    };

    const directory = buildOperationalAreaDirectory({
      snapshot,
      adminUsers: [
        {
          id: "u-1",
          name: "K. Behera",
          role: "RESPONDER",
          isActive: true,
          responderProfile: {
            id: "r-1",
            division: "Odisha Forest Division",
            designation: "Unit R-01",
            status: "AVAILABLE",
          },
        },
      ],
      isDemoData: false,
    });

    expect(directory.some((d) => d.areaType === "DIVISION")).toBe(true);
    expect(directory.some((d) => d.areaType === "GEOFENCE")).toBe(true);
    expect(directory.some((d) => d.areaType === "VILLAGE")).toBe(true);
    expect(directory.some((d) => d.areaType === "RESPONDER_SECTOR")).toBe(true);

    const onlyVillages = filterOperationalAreas(directory, {
      ...DEFAULT_AREA_FILTERS,
      areaType: "VILLAGE",
    });
    expect(onlyVillages).toHaveLength(1);
    expect(onlyVillages[0]?.name).toBe("Mahulia");

    const bySearch = filterOperationalAreas(directory, {
      ...DEFAULT_AREA_FILTERS,
      query: "Kapilas",
    });
    expect(bySearch.some((d) => d.name === "Kapilas Buffer")).toBe(true);
  });

  it("builds honest demo sector directory without inventing geofences or villages", () => {
    const demoDirectory = buildOperationalAreaDirectory({
      snapshot: null,
      adminUsers: [],
      demoResponders: DEMO_RESPONDERS,
      demoIncidents: DEMO_INCIDENTS,
      isDemoData: true,
    });

    expect(demoDirectory.length).toBeGreaterThan(0);
    expect(
      demoDirectory.every((item) => item.areaType === "RESPONDER_SECTOR"),
    ).toBe(true);
  });
});
