import type {
  LiveAiPlanEvent,
  LiveGeofenceTransition,
  LiveRouteObstruction,
} from "@/hooks/use-realtime-socket";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import type { Incident, SafetyAlert, SightingReport, UserRole } from "@/types";

export interface WorkspaceNotificationItem {
  id: string;
  href: string;
  tag: string;
  timeLabel: string;
  title: string;
  detail: string;
}

export function buildWorkspaceNotifications(params: {
  workspaceRole?: UserRole;
  incidents: readonly Incident[];
  citizenAlerts: readonly SafetyAlert[];
  citizenReports: readonly SightingReport[];
  aiPlanEvents: readonly LiveAiPlanEvent[];
  routeObstructions: readonly LiveRouteObstruction[];
  geofenceTransitions: readonly LiveGeofenceTransition[];
  lastAssignmentSignalAt: number;
}): WorkspaceNotificationItem[] {
  const {
    workspaceRole,
    incidents,
    citizenAlerts,
    citizenReports,
    aiPlanEvents,
    routeObstructions,
    geofenceTransitions,
    lastAssignmentSignalAt,
  } = params;

  const result: WorkspaceNotificationItem[] = [];
  const seenIds = new Set<string>();
  const pushUnique = (item: WorkspaceNotificationItem) => {
    if (seenIds.has(item.id)) return;
    seenIds.add(item.id);
    result.push(item);
  };

  if (workspaceRole === "OFFICER") {
    for (const plan of aiPlanEvents.slice(0, 2)) {
      pushUnique({
        id: `plan-${plan.eventId}`,
        href: "/officer/intelligence",
        tag: "AI Reassessment",
        timeLabel: formatShortTimestamp(plan.timestamp),
        title: plan.triggerReason,
        detail: `${plan.recommendedCandidates.length} candidate unit(s) · review required`,
      });
    }
    for (const obs of routeObstructions.slice(0, 2)) {
      pushUnique({
        id: `obs-${obs.eventId}`,
        href: "/officer/map",
        tag: `Road ${obs.severity}`,
        timeLabel: formatShortTimestamp(obs.timestamp),
        title: obs.description,
        detail: "Broadcasted route obstruction",
      });
    }
    for (const gf of geofenceTransitions.slice(0, 2)) {
      pushUnique({
        id: `gf-${gf.eventId}`,
        href: "/officer/map",
        tag: "Geofence",
        timeLabel: formatShortTimestamp(gf.timestamp),
        title: `${gf.zoneName} · ${gf.transition}`,
        detail: `${gf.entityType} transition event`,
      });
    }
    const pendingIncidents = incidents
      .filter(
        (inc) =>
          inc.operationalStatus !== "RESOLVED" &&
          (inc.verificationStatus === "PENDING_REVIEW" ||
            inc.verificationStatus === "UNDER_REVIEW" ||
            !inc.assignedResponderId),
      )
      .slice(0, 4);
    for (const inc of pendingIncidents) {
      pushUnique({
        id: `inc-${inc.id}`,
        href: `/officer/incidents/${inc.id}`,
        tag: inc.code,
        timeLabel: formatShortTimestamp(inc.reportedAtIso),
        title: inc.generalLocation,
        detail: `${inc.verificationStatus.replaceAll("_", " ")} · ${inc.operationalStatus.replaceAll("_", " ")}`,
      });
    }
    return result.slice(0, 6);
  }

  if (workspaceRole === "CITIZEN") {
    for (const alert of citizenAlerts.filter((a) => a.isActive).slice(0, 3)) {
      pushUnique({
        id: `alert-${alert.id}`,
        href: "/citizen/alerts",
        tag: alert.severity,
        timeLabel: alert.publishedAtLabel,
        title: alert.title,
        detail: alert.affectedLocality,
      });
    }
    for (const rpt of citizenReports
      .filter((r) => r.verificationStatus === "VERIFIED")
      .slice(0, 2)) {
      pushUnique({
        id: `rpt-${rpt.id}`,
        href: "/citizen/my-reports",
        tag: rpt.id,
        timeLabel: formatShortTimestamp(rpt.observedAtIso),
        title: rpt.localityName,
        detail: "Report verified by forest control",
      });
    }
    return result.slice(0, 5);
  }

  if (workspaceRole === "RESPONDER") {
    if (lastAssignmentSignalAt > 0) {
      pushUnique({
        id: `assign-sig-${lastAssignmentSignalAt}`,
        href: "/responder/assignments",
        tag: "Dispatch Signal",
        timeLabel: formatShortTimestamp(
          new Date(lastAssignmentSignalAt).toISOString(),
        ),
        title: "Assignment update received",
        detail: "Open Active Assignments to review instructions",
      });
    }
    for (const obs of routeObstructions.slice(0, 2)) {
      pushUnique({
        id: `r-obs-${obs.eventId}`,
        href: "/responder/assignments",
        tag: "Obstruction",
        timeLabel: formatShortTimestamp(obs.timestamp),
        title: obs.description,
        detail: `Severity: ${obs.severity}`,
      });
    }
    return result.slice(0, 5);
  }

  if (workspaceRole === "ADMIN") {
    for (const gf of geofenceTransitions.slice(0, 2)) {
      pushUnique({
        id: `a-gf-${gf.eventId}`,
        href: "/admin/areas",
        tag: "Geofence",
        timeLabel: formatShortTimestamp(gf.timestamp),
        title: `${gf.zoneName} (${gf.transition})`,
        detail: `${gf.entityType} spatial transition`,
      });
    }
    for (const obs of routeObstructions.slice(0, 2)) {
      pushUnique({
        id: `a-obs-${obs.eventId}`,
        href: "/admin/areas",
        tag: "Obstruction",
        timeLabel: formatShortTimestamp(obs.timestamp),
        title: obs.description,
        detail: `Severity: ${obs.severity}`,
      });
    }
  }

  return result;
}
