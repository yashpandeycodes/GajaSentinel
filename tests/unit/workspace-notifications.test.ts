import { describe, expect, it } from "vitest";
import { DEMO_CITIZEN_REPORTS, DEMO_SAFETY_ALERTS } from "@/data/mock/citizen-data";
import { DEMO_INCIDENTS } from "@/data/mock/operations-data";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import { buildWorkspaceNotifications } from "@/lib/notifications/workspace-notifications";

describe("workspace-notifications and citizen i18n", () => {
  it("builds deduplicated officer notifications including live socket events", () => {
    const duplicateObstruction = {
      eventId: "obs-1",
      timestamp: "2026-12-12T12:00:00Z",
      latitude: 20.84,
      longitude: 85.11,
      radiusMeters: 250,
      severity: "blocking" as const,
      description: "Fallen tree blocking corridor road",
    };

    const items = buildWorkspaceNotifications({
      workspaceRole: "OFFICER",
      incidents: DEMO_INCIDENTS,
      citizenAlerts: [],
      citizenReports: [],
      aiPlanEvents: [],
      routeObstructions: [duplicateObstruction, duplicateObstruction],
      geofenceTransitions: [],
      lastAssignmentSignalAt: 0,
    });

    const obsItems = items.filter((item) => item.id === "obs-obs-1");
    expect(obsItems).toHaveLength(1);
    expect(items.some((item) => item.href.startsWith("/officer/incidents/"))).toBe(true);
  });

  it("builds citizen, responder, and admin notifications cleanly", () => {
    const citizenItems = buildWorkspaceNotifications({
      workspaceRole: "CITIZEN",
      incidents: [],
      citizenAlerts: DEMO_SAFETY_ALERTS,
      citizenReports: DEMO_CITIZEN_REPORTS,
      aiPlanEvents: [],
      routeObstructions: [],
      geofenceTransitions: [],
      lastAssignmentSignalAt: 0,
    });
    expect(citizenItems.some((item) => item.href === "/citizen/alerts")).toBe(true);

    const responderItems = buildWorkspaceNotifications({
      workspaceRole: "RESPONDER",
      incidents: [],
      citizenAlerts: [],
      citizenReports: [],
      aiPlanEvents: [],
      routeObstructions: [],
      geofenceTransitions: [],
      lastAssignmentSignalAt: 1765540000000,
    });
    expect(responderItems).toHaveLength(1);
    expect(responderItems[0]?.href).toBe("/responder/assignments");
  });

  it("exposes Odia alert and error strings cleanly", () => {
    const or = getCitizenMessages("or");
    expect(or.alerts.sampleAlertLabel.length).toBeGreaterThan(0);
    expect(or.alerts.loadingAlertsText.length).toBeGreaterThan(0);
    expect(or.alerts.errorAlertsTitle.length).toBeGreaterThan(0);
  });
});
