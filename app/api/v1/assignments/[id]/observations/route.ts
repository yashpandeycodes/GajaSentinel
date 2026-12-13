import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { LocalEvidenceStorageAdapter } from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";

/**
 * Responder field observation upload & listing (`GET` / `POST /api/v1/assignments/[id]/observations`).
 * Allows assigned Field Responders (or Officers/Admins) to upload on-site field notes,
 * updated herd counts, and optional photo evidence directly onto the linked incident.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth(["RESPONDER", "OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await context.params;
  const assignment = await prisma.assignment.findUnique({
    where: { id },
    include: { responder: { select: { userId: true } } },
  });

  if (!assignment) {
    return NextResponse.json(
      { success: false, message: "Assignment not found." },
      { status: 404 },
    );
  }

  if (
    auth.user.role === "RESPONDER" &&
    assignment.responder.userId !== auth.user.id
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const rows = await prisma.notification.findMany({
    where: { type: "FIELD_OBSERVATION" },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
    select: {
      id: true,
      title: true,
      message: true,
      metadata: true,
      createdAt: true,
    },
  });

  const observations = rows.filter((row) => {
    const meta =
      row.metadata && typeof row.metadata === "object"
        ? (row.metadata as Record<string, unknown>)
        : {};
    return (
      meta.assignmentId === assignment.id ||
      meta.incidentId === assignment.incidentId
    );
  });

  return NextResponse.json(
    { success: true, observations },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth(["RESPONDER", "OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await context.params;
  const assignment = await prisma.assignment.findUnique({
    where: { id },
    include: {
      responder: { select: { id: true, userId: true, division: true } },
      incident: { select: { id: true, title: true } },
    },
  });

  if (!assignment) {
    return NextResponse.json(
      { success: false, message: "Assignment not found." },
      { status: 404 },
    );
  }

  if (
    auth.user.role === "RESPONDER" &&
    assignment.responder.userId !== auth.user.id
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  try {
    let observationNote = "";
    let observedCountRaw: string | null = null;
    let conditionTag = "HERD_CONFIRMED";
    let photoUri: string | null = null;

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      observationNote = String(form.get("observationNote") ?? "").trim();
      const rawCount = form.get("observedElephantCount");
      observedCountRaw = typeof rawCount === "string" ? rawCount.trim() : null;
      conditionTag =
        String(form.get("conditionTag") ?? "HERD_CONFIRMED").trim() ||
        "HERD_CONFIRMED";

      const rawPhoto = form.get("file");
      if (
        rawPhoto &&
        typeof rawPhoto !== "string" &&
        typeof rawPhoto.arrayBuffer === "function" &&
        rawPhoto.size > 0
      ) {
        const mime = rawPhoto.type || "image/jpeg";
        const ext =
          mime === "image/png" ? ".png" : mime === "image/webp" ? ".webp" : ".jpg";
        const bytes = Buffer.from(await rawPhoto.arrayBuffer());
        if (bytes.byteLength <= 5 * 1024 * 1024) {
          const storage = new LocalEvidenceStorageAdapter();
          const stored = await storage.putObject({
            folder: path.posix.join("evidence", "field-observations"),
            safeFilename: `${assignment.id}-${crypto.randomUUID().slice(0, 8)}${ext}`,
            bytes,
            mimeType: mime,
          });
          photoUri = stored.storageUri;
        }
      }
    } else {
      const body = (await request.json().catch(() => null)) as {
        observationNote?: unknown;
        observedElephantCount?: unknown;
        conditionTag?: unknown;
      } | null;
      observationNote =
        typeof body?.observationNote === "string"
          ? body.observationNote.trim()
          : "";
      observedCountRaw =
        body?.observedElephantCount !== undefined
          ? String(body.observedElephantCount)
          : null;
      if (typeof body?.conditionTag === "string" && body.conditionTag.trim()) {
        conditionTag = body.conditionTag.trim();
      }
    }

    if (observationNote.length < 5) {
      return NextResponse.json(
        {
          success: false,
          message: "Observation note must be at least 5 characters.",
        },
        { status: 400 },
      );
    }

    const parsedCount =
      observedCountRaw && /^\d+$/.test(observedCountRaw)
        ? Math.max(0, Math.min(500, Number(observedCountRaw)))
        : null;

    const officers = await prisma.user.findMany({
      where: { role: { in: ["OFFICER", "ADMIN"] }, isActive: true },
      select: { id: true },
      take: 25,
    });

    const recipientIds = Array.from(
      new Set([assignment.assignedById, ...officers.map((o) => o.id)]),
    );

    const now = new Date();
    const metadata = {
      observationId: `obs-${crypto.randomUUID().slice(0, 8)}`,
      assignmentId: assignment.id,
      incidentId: assignment.incidentId,
      responderId: assignment.responderId,
      responderName: auth.user.name,
      conditionTag,
      observedElephantCount: parsedCount,
      photoUri,
      recordedAt: now.toISOString(),
    };

    await prisma.$transaction(async (tx) => {
      if (parsedCount !== null && parsedCount > 0) {
        await tx.incident.update({
          where: { id: assignment.incidentId },
          data: { elephantCount: parsedCount },
        });
      }

      await tx.notification.createMany({
        data: recipientIds.map((userId) => ({
          userId,
          title: `Field Observation · ${assignment.incident.title}`,
          message: observationNote,
          type: "FIELD_OBSERVATION",
          metadata,
          createdAt: now,
        })),
      });
    });

    void publishRealtimeDomainEvent({
      eventName: "incident:updated",
      divisionId: assignment.responder.division || "Odisha Forest Division",
      actorUserId: auth.user.id,
      payload: {
        incidentId: assignment.incidentId,
        fieldObservation: {
          ...metadata,
          note: observationNote,
        },
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Field observation uploaded to incident log.",
        observation: {
          ...metadata,
          message: observationNote,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[FIELD OBSERVATION ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to upload field observation." },
      { status: 500 },
    );
  }
}
