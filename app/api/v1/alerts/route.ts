import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getOperationalSettings } from "@/lib/admin/admin-pg-store";
import { requireAuth } from "@/lib/authorization";
import {
  listAlertAckStats,
  listOpsMetadataByKind,
  mergeOpsMetadata,
  recordGovernanceAudit,
} from "@/lib/pg-operational-store";
import { prisma } from "@/lib/prisma";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";

type AlertSeverity = "HIGH" | "ADVISORY" | "RESOLVED";

interface AlertOpsMetadata extends Record<string, unknown> {
  alertId?: string;
  title?: string;
  message?: string;
  odiaTitle?: string;
  odiaMessage?: string;
  affectedLocality?: string;
  affectedVillages?: string[];
  expiryIso?: string;
  sourcePlanId?: string;
  status?: "ACTIVE" | "CANCELLED";
  cancelledReason?: string;
  cancelledAtIso?: string;
  updatedAtIso?: string;
}

const isoDateStringSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: "expiryIso must be a valid ISO timestamp.",
  });

const publishAlertSchema = z
  .object({
    incidentId: z.string().uuid().optional(),
    title: z.string().trim().min(5).max(160),
    message: z.string().trim().min(10).max(1000),
    odiaTitle: z.string().trim().min(2).max(240).optional(),
    odiaMessage: z.string().trim().min(2).max(1500).optional(),
    affectedLocality: z.string().trim().min(2).max(160),
    affectedVillages: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    expiryIso: isoDateStringSchema.optional(),
    sourcePlanId: z.string().trim().min(1).max(120).optional(),
    severity: z.enum(["advisory", "warning", "urgent"]).default("warning"),
    guidanceSteps: z.array(z.string().trim().min(3).max(240)).max(6).optional(),
    targetVillageIds: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
  })
  .strict();

const updateAlertSchema = z
  .object({
    alertId: z.string().trim().min(1).max(160),
    title: z.string().trim().min(5).max(160).optional(),
    message: z.string().trim().min(10).max(1000).optional(),
    odiaTitle: z.string().trim().max(240).optional(),
    odiaMessage: z.string().trim().max(1500).optional(),
    affectedVillages: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    expiryIso: isoDateStringSchema.optional(),
    status: z.enum(["ACTIVE", "CANCELLED"]).optional(),
    cancelledReason: z.string().trim().max(500).optional(),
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
        summary: inc.description ?? "Verified elephant movement advisory.",
        guidanceSteps: buildGuidanceSteps(severity),
        isActive: inc.status !== "RESOLVED" && inc.status !== "CLOSED",
        isDemo: false,
        acknowledgedByUser: acknowledgedMap.has(inc.id),
        acknowledgedAtIso: acknowledgedMap.get(inc.id),
      };
    });

    const baseAlerts = [...customAlerts, ...incidentAlerts];
    const allAlertIds = baseAlerts.map((a) => a.id);
    const [opsMetaMap, ackStatsMap] = await Promise.all([
      listOpsMetadataByKind<AlertOpsMetadata>("alert", allAlertIds).catch(
        () => new Map<string, AlertOpsMetadata>(),
      ),
      listAlertAckStats(allAlertIds, auth.user.id).catch(
        () =>
          new Map<
            string,
            {
              received: number;
              understood: number;
              needAssistance: number;
              total: number;
              myResponseType?: "RECEIVED" | "UNDERSTOOD" | "NEED_ASSISTANCE";
            }
          >(),
      ),
    ]);

    const isOfficerOrAdmin =
      auth.user.role === "OFFICER" || auth.user.role === "ADMIN";
    const nowMs = Date.now();

    const alerts = baseAlerts
      .map((item) => {
        const opsMeta = opsMetaMap.get(item.id);
        const ackStats = ackStatsMap.get(item.id);

        const expiryIso =
          typeof opsMeta?.expiryIso === "string" ? opsMeta.expiryIso : undefined;
        const isExpired =
          Boolean(expiryIso) &&
          !Number.isNaN(Date.parse(expiryIso!)) &&
          Date.parse(expiryIso!) <= nowMs;
        const explicitStatus: "ACTIVE" | "CANCELLED" =
          opsMeta?.status === "CANCELLED" ? "CANCELLED" : "ACTIVE";
        const isActive =
          item.isActive && explicitStatus !== "CANCELLED" && !isExpired;
        const resolvedSeverity: AlertSeverity =
          explicitStatus === "CANCELLED" ? "RESOLVED" : item.severity;

        const myResponseType = ackStats?.myResponseType;
        const acknowledgedByUser =
          Boolean(myResponseType) || item.acknowledgedByUser;

        return {
          ...item,
          severity: resolvedSeverity,
          title:
            typeof opsMeta?.title === "string" && opsMeta.title.trim()
              ? opsMeta.title
              : item.title,
          summary:
            typeof opsMeta?.message === "string" && opsMeta.message.trim()
              ? opsMeta.message
              : item.summary,
          ...(typeof opsMeta?.odiaTitle === "string" && opsMeta.odiaTitle.trim()
            ? { odiaTitle: opsMeta.odiaTitle }
            : {}),
          ...(typeof opsMeta?.odiaMessage === "string" &&
          opsMeta.odiaMessage.trim()
            ? { odiaMessage: opsMeta.odiaMessage }
            : {}),
          ...(Array.isArray(opsMeta?.affectedVillages) &&
          opsMeta.affectedVillages.length > 0
            ? { affectedVillages: opsMeta.affectedVillages }
            : {}),
          ...(expiryIso ? { expiryIso } : {}),
          status: explicitStatus,
          isActive,
          acknowledgedByUser,
          ...(myResponseType
            ? { myResponseType, ackResponseType: myResponseType }
            : {}),
          ...(isOfficerOrAdmin
            ? {
                ackStats: {
                  received: ackStats?.received ?? 0,
                  understood: ackStats?.understood ?? 0,
                  needAssistance: ackStats?.needAssistance ?? 0,
                  total: ackStats?.total ?? 0,
                },
              }
            : {}),
        };
      })
      .sort(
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
      odiaTitle,
      odiaMessage,
      affectedLocality,
      affectedVillages,
      expiryIso,
      sourcePlanId,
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

    const [activeCitizens, opSettings] = await Promise.all([
      prisma.user.findMany({
        where: { role: "CITIZEN", isActive: true },
        select: { id: true },
        take: 500,
      }),
      getOperationalSettings().catch(() => null),
    ]);

    const alertId = `alert-${crypto.randomUUID()}`;
    const uiSeverity = mapPublishSeverityToUi(severity);
    const resolvedGuidance =
      guidanceSteps && guidanceSteps.length > 0
        ? guidanceSteps
        : buildGuidanceSteps(uiSeverity);

    const recipientIds =
      activeCitizens.length > 0
        ? activeCitizens.map((u) => u.id)
        : [auth.user.id];

    const now = new Date();
    const resolvedVillages =
      affectedVillages && affectedVillages.length > 0
        ? affectedVillages
        : targetVillageIds && targetVillageIds.length > 0
          ? targetVillageIds
          : [affectedLocality];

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
          affectedVillages: resolvedVillages,
          ...(odiaTitle ? { odiaTitle } : {}),
          ...(odiaMessage ? { odiaMessage } : {}),
          ...(expiryIso ? { expiryIso } : {}),
          ...(sourcePlanId ? { sourcePlanId } : {}),
          guidanceSteps: resolvedGuidance,
          publishedById: auth.user.id,
          publishedByName: auth.user.name,
        },
        createdAt: now,
      })),
    });

    await mergeOpsMetadata<AlertOpsMetadata>({
      entityKind: "alert",
      entityId: alertId,
      patch: {
        alertId,
        title,
        message,
        ...(odiaTitle ? { odiaTitle } : {}),
        ...(odiaMessage ? { odiaMessage } : {}),
        affectedLocality,
        affectedVillages: resolvedVillages,
        ...(expiryIso ? { expiryIso } : {}),
        ...(sourcePlanId ? { sourcePlanId } : {}),
        status: "ACTIVE",
        updatedAtIso: now.toISOString(),
      },
      updatedBy: auth.user.id,
    }).catch(() => {});

    await recordGovernanceAudit({
      category: "ALERT",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "COMMUNITY_ALERT_PUBLISHED",
      targetId: alertId,
      details: {
        severity,
        affectedLocality,
        affectedVillages: resolvedVillages,
        expiryIso: expiryIso ?? null,
        sourcePlanId: sourcePlanId ?? null,
        citizenAcknowledgementRequired:
          opSettings?.citizenAcknowledgementRequired ?? true,
        recipientCount: recipientIds.length,
      },
    }).catch(() => {});

    void publishRealtimeDomainEvent({
      eventName: "alert:published",
      actorUserId: auth.user.id,
      payload: {
        alertId,
        ...(incidentId ? { incidentId } : {}),
        severity,
        title,
        message,
        ...(odiaTitle ? { odiaTitle } : {}),
        ...(odiaMessage ? { odiaMessage } : {}),
        ...(expiryIso ? { expiryIso } : {}),
        targetVillageIds: resolvedVillages,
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
          affectedVillages: resolvedVillages,
          ...(odiaTitle ? { odiaTitle } : {}),
          ...(odiaMessage ? { odiaMessage } : {}),
          ...(expiryIso ? { expiryIso } : {}),
          status: "ACTIVE" as const,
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

/**
 * Allows Officers/Admins to edit an existing advisory (English/Odia text, affected villages, expiry)
 * or cancel / issue an All-Clear (`status: "CANCELLED"`), broadcasting an immediate refresh.
 */
export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(["OFFICER", "ADMIN"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const body = await request.json().catch(() => null);
    const parsed = updateAlertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid alert update payload.",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const {
      alertId,
      title,
      message,
      odiaTitle,
      odiaMessage,
      affectedVillages,
      expiryIso,
      status,
      cancelledReason,
    } = parsed.data;

    const nowIso = new Date().toISOString();
    const patch: Partial<AlertOpsMetadata> = {
      alertId,
      ...(title !== undefined ? { title } : {}),
      ...(message !== undefined ? { message } : {}),
      ...(odiaTitle !== undefined ? { odiaTitle } : {}),
      ...(odiaMessage !== undefined ? { odiaMessage } : {}),
      ...(affectedVillages !== undefined ? { affectedVillages } : {}),
      ...(expiryIso !== undefined ? { expiryIso } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(cancelledReason !== undefined ? { cancelledReason } : {}),
      ...(status === "CANCELLED" ? { cancelledAtIso: nowIso } : {}),
      updatedAtIso: nowIso,
    };

    const updatedMeta = await mergeOpsMetadata<AlertOpsMetadata>({
      entityKind: "alert",
      entityId: alertId,
      patch,
      updatedBy: auth.user.id,
    });

    await recordGovernanceAudit({
      category: "ALERT",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action:
        status === "CANCELLED"
          ? "COMMUNITY_ALERT_CANCELLED"
          : "COMMUNITY_ALERT_UPDATED",
      targetId: alertId,
      details: patch,
    }).catch(() => {});

    void publishRealtimeDomainEvent({
      eventName: "alert:published",
      actorUserId: auth.user.id,
      payload: {
        alertId,
        action: status === "CANCELLED" ? "CANCELLED" : "UPDATED",
        ...(title ? { title } : {}),
        ...(message ? { message } : {}),
        ...(odiaTitle ? { odiaTitle } : {}),
        ...(odiaMessage ? { odiaMessage } : {}),
        ...(status ? { status } : {}),
        approvedByOfficerId: auth.user.id,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        status === "CANCELLED"
          ? "Alert cancelled / marked All-Clear and broadcasted."
          : "Alert updated and broadcasted.",
      alertId,
      metadata: updatedMeta,
    });
  } catch (error) {
    console.error("[UPDATE ALERT ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to update safety alert." },
      { status: 500 },
    );
  }
}
