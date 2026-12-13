import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";

type AlertSeverity = "HIGH" | "ADVISORY" | "RESOLVED";

const publishAlertSchema = z
  .object({
    incidentId: z.string().uuid().optional(),
    title: z.string().trim().min(5).max(160),
    message: z.string().trim().min(10).max(1000),
    affectedLocality: z.string().trim().min(2).max(160),
    severity: z.enum(["advisory", "warning", "urgent"]).default("warning"),
    guidanceSteps: z.array(z.string().trim().min(3).max(240)).max(6).optional(),
    targetVillageIds: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
  })
  .strict();

function mapRiskToAlertSeverity(
  status: string,
  riskLevel: string,
): AlertSeverity {
  if (status === "RESOLVED" || status === "CLOSED") {
    return "RESOLVED";
  }
  if (riskLevel === "CRITICAL" || riskLevel === "HIGH") {
    return "HIGH";
  }
  return "ADVISORY";
}

function mapPublishSeverityToUi(
  severity: "advisory" | "warning" | "urgent",
): AlertSeverity {
  return severity === "urgent" || severity === "warning" ? "HIGH" : "ADVISORY";
}

function buildGuidanceSteps(severity: AlertSeverity): string[] {
  if (severity === "RESOLVED") {
    return [
      "Situation reported as stabilized by forest response teams.",
      "Continue avoiding forest edges after dusk as a precaution.",
      "Report any new movement immediately through GajaSentinel.",
    ];
  }
  if (severity === "HIGH") {
    return [
      "Stay indoors after dusk and keep livestock inside secure shelters.",
      "Avoid approaching, shouting at, or flashing bright lights toward elephants.",
      "Keep roads clear for Forest Rapid Response units.",
    ];
  }
  return [
    "Exercise caution when travelling along village buffer roads.",
    "Monitor verified updates from forest officials before outdoor travel.",
  ];
}

function formatPublishedLabel(date: Date): string {
  const diffMinutes = Math.max(
    1,
    Math.round((Date.now() - date.getTime()) / 60_000),
  );
  if (diffMinutes < 60) return `${diffMinutes} min ago`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hr ago`;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

/**
 * Citizen-safe public safety advisories derived from officer-verified incidents
 * and explicit officer-approved village advisories.
 * Strictly redacts exact wildlife coordinates and responder telemetry.
 */
export async function GET() {
  try {
    const auth = await requireAuth();
    if (!auth.authorized) {
      return auth.response;
    }

    const [incidents, publishedNotifications, userAckRows] = await Promise.all([
      prisma.incident.findMany({
        where: {
          status: {
            in: [
              "VERIFIED",
              "RESPONSE_PLANNED",
              "RESPONDING",
              "ESCALATED",
              "RESOLVED",
            ],
          },
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 20,
        select: {
          id: true,
          title: true,
          description: true,
          village: true,
          district: true,
          riskLevel: true,
          status: true,
          verifiedAt: true,
          updatedAt: true,
          createdAt: true,
        },
      }),
      prisma.notification.findMany({
        where: { type: "VILLAGE_SAFETY_ALERT" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 40,
        select: {
          id: true,
          title: true,
          message: true,
          metadata: true,
          createdAt: true,
        },
      }),
      prisma.notification.findMany({
        where: {
          userId: auth.user.id,
          isRead: true,
          type: { in: ["VILLAGE_SAFETY_ALERT", "ALERT_ACKNOWLEDGEMENT"] },
        },
        select: {
          metadata: true,
          readAt: true,
          createdAt: true,
        },
        take: 100,
      }),
    ]);

    const acknowledgedMap = new Map<string, string>();
    for (const ack of userAckRows) {
      const meta =
        ack.metadata && typeof ack.metadata === "object"
          ? (ack.metadata as Record<string, unknown>)
          : {};
      if (typeof meta.alertId === "string" && meta.alertId.length > 0) {
        acknowledgedMap.set(
          meta.alertId,
          (ack.readAt ?? ack.createdAt).toISOString(),
        );
      }
    }

    const seenBroadcastIds = new Set<string>();
    const customAlerts = [];
    for (const row of publishedNotifications) {
      const meta =
        row.metadata && typeof row.metadata === "object"
          ? (row.metadata as Record<string, unknown>)
          : {};
      const alertKey =
        typeof meta.alertId === "string" && meta.alertId.length > 0
          ? meta.alertId
          : `${row.title}:${row.message}`;
      if (seenBroadcastIds.has(alertKey)) continue;
      seenBroadcastIds.add(alertKey);

      const rawSeverity = meta.severity;
      const severity: AlertSeverity =
        rawSeverity === "urgent" || rawSeverity === "warning"
          ? "HIGH"
          : "ADVISORY";
      const guidanceSteps = Array.isArray(meta.guidanceSteps)
        ? meta.guidanceSteps.filter((s): s is string => typeof s === "string")
        : buildGuidanceSteps(severity);

      customAlerts.push({
        id: alertKey,
        severity,
        affectedLocality:
          typeof meta.affectedLocality === "string"
            ? meta.affectedLocality
            : "Odisha Buffer Zone",
        publishedAtLabel: formatPublishedLabel(row.createdAt),
        publishedAtIso: row.createdAt.toISOString(),
        title: row.title,
        summary: row.message,
        guidanceSteps,
        isActive: true,
        isDemo: false,
        acknowledgedByUser: acknowledgedMap.has(alertKey),
        acknowledgedAtIso: acknowledgedMap.get(alertKey),
      });
    }

    const incidentAlerts = incidents.map((inc) => {
      const severity = mapRiskToAlertSeverity(inc.status, inc.riskLevel);
      const affectedLocality =
        [inc.village, inc.district].filter(Boolean).join(", ") ||
        "Odisha Buffer Zone";
      const publishedAt = inc.verifiedAt ?? inc.updatedAt ?? inc.createdAt;

      return {
        id: inc.id,
        severity,
        affectedLocality,
        publishedAtLabel: formatPublishedLabel(publishedAt),
        publishedAtIso: publishedAt.toISOString(),
        title: inc.title,
        summary: inc.description,
        guidanceSteps: buildGuidanceSteps(severity),
        isActive: inc.status !== "RESOLVED" && inc.status !== "CLOSED",
        isDemo: false,
        acknowledgedByUser: acknowledgedMap.has(inc.id),
        acknowledgedAtIso: acknowledgedMap.get(inc.id),
      };
    });

    const alerts = [...customAlerts, ...incidentAlerts].sort(
      (a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso),
    );

    return NextResponse.json(
      {
        success: true,
        alerts,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("[CITIZEN ALERTS ERROR]", error);
    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 },
    );
  }
}

/**
 * Officer/Admin approved village safety alert broadcast.
 * Persists Notification rows for active citizens and publishes `alert:published`
 * to Socket.IO citizen `:public` rooms without ever exposing raw coordinates.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(["OFFICER", "ADMIN"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const body = await request.json().catch(() => null);
    const parsed = publishAlertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid alert payload",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const {
      incidentId,
      title,
      message,
      affectedLocality,
      severity,
      guidanceSteps,
      targetVillageIds,
    } = parsed.data;

    if (incidentId) {
      const incident = await prisma.incident.findUnique({
        where: { id: incidentId },
        select: { id: true },
      });
      if (!incident) {
        return NextResponse.json(
          { success: false, message: "Linked incident not found." },
          { status: 404 },
        );
      }
    }

    const alertId = `alert-${crypto.randomUUID()}`;
    const uiSeverity = mapPublishSeverityToUi(severity);
    const resolvedGuidance =
      guidanceSteps && guidanceSteps.length > 0
        ? guidanceSteps
        : buildGuidanceSteps(uiSeverity);

    const activeCitizens = await prisma.user.findMany({
      where: { role: "CITIZEN", isActive: true },
      select: { id: true },
      take: 500,
    });

    const recipientIds =
      activeCitizens.length > 0
        ? activeCitizens.map((u) => u.id)
        : [auth.user.id];

    const now = new Date();
    await prisma.notification.createMany({
      data: recipientIds.map((userId) => ({
        userId,
        title,
        message,
        type: "VILLAGE_SAFETY_ALERT",
        metadata: {
          alertId,
          incidentId: incidentId ?? null,
          severity,
          affectedLocality,
          guidanceSteps: resolvedGuidance,
          publishedById: auth.user.id,
          publishedByName: auth.user.name,
        },
        createdAt: now,
      })),
    });

    void publishRealtimeDomainEvent({
      eventName: "alert:published",
      actorUserId: auth.user.id,
      payload: {
        alertId,
        ...(incidentId ? { incidentId } : {}),
        severity,
        title,
        message,
        targetVillageIds: targetVillageIds ?? [affectedLocality],
        approvedByOfficerId: auth.user.id,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Village safety alert published to citizens.",
        alert: {
          id: alertId,
          severity: uiSeverity,
          affectedLocality,
          publishedAtLabel: "Just now",
          publishedAtIso: now.toISOString(),
          title,
          summary: message,
          guidanceSteps: resolvedGuidance,
          isActive: true,
          isDemo: false,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[PUBLISH ALERT ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to publish village safety alert." },
      { status: 500 },
    );
  }
}
