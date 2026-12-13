import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/authorization";
import { saveAlertAcknowledgement } from "@/lib/pg-operational-store";
import { prisma } from "@/lib/prisma";

const ackSchema = z
  .object({
    alertId: z.string().trim().min(1).max(160),
    responseType: z
      .enum(["RECEIVED", "UNDERSTOOD", "NEED_ASSISTANCE"])
      .default("RECEIVED"),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

/**
 * Allows citizens/users to confirm receipt of a community safety alert (`POST /api/v1/alerts/acknowledge`).
 * Persists 3-state acknowledgement in gaja_alert_acknowledgements AND marks matching
 * Notification rows read (`isRead = true`).
 */
export async function POST(request: Request) {
  const auth = await requireAuth();
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = ackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: "Invalid alert acknowledgement payload." },
      { status: 400 },
    );
  }

  const { alertId, responseType, note } = parsed.data;
  const now = new Date();

  try {
    const ackRecord = await saveAlertAcknowledgement({
      alertId,
      userId: auth.user.id,
      responseType,
      note,
    });

    const existingRows = await prisma.notification.findMany({
      where: {
        userId: auth.user.id,
        type: { in: ["VILLAGE_SAFETY_ALERT", "ALERT_ACKNOWLEDGEMENT"] },
      },
      select: { id: true, type: true, metadata: true },
      take: 100,
    });

    const matchingIds: string[] = [];
    for (const row of existingRows) {
      const meta =
        row.metadata && typeof row.metadata === "object"
          ? (row.metadata as Record<string, unknown>)
          : {};
      if (meta.alertId === alertId) {
        matchingIds.push(row.id);
      }
    }

    if (matchingIds.length > 0) {
      await prisma.notification.updateMany({
        where: { id: { in: matchingIds } },
        data: { isRead: true, readAt: now },
      });
    } else {
      await prisma.notification.create({
        data: {
          userId: auth.user.id,
          title: "Community Alert Receipt Confirmed",
          message: `Confirmed (${responseType}) for safety alert ${alertId}.`,
          type: "ALERT_ACKNOWLEDGEMENT",
          isRead: true,
          readAt: now,
          metadata: {
            alertId,
            responseType,
            ...(ackRecord.note ? { note: ackRecord.note } : {}),
            acknowledgedAt: now.toISOString(),
          },
        },
      });
    }

    return NextResponse.json({
      success: true,
      alertId,
      responseType: ackRecord.responseType,
      ...(ackRecord.note ? { note: ackRecord.note } : {}),
      acknowledgedByUser: true,
      acknowledgedAtIso: now.toISOString(),
    });
  } catch (error) {
    console.error("[ALERT ACKNOWLEDGE ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to record alert receipt confirmation." },
      { status: 500 },
    );
  }
}
