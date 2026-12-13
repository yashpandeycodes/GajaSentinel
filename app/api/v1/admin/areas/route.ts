import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCircularGeofenceRecord,
  listDivisionsAndGeofences,
  toggleGeofenceActiveRecord,
  upsertDivisionRecord,
} from "@/lib/admin/admin-pg-store";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

const createAreaSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("division"),
      name: z.string().trim().min(2).max(120),
      district: z.string().trim().min(2).max(120),
    })
    .strict(),
  z
    .object({
      kind: z.literal("geofence"),
      name: z.string().trim().min(2).max(120),
      divisionId: z.string().trim().min(2).max(120),
      district: z.string().trim().max(120).optional(),
      zoneType: z
        .enum([
          "village_buffer",
          "elephant_corridor",
          "incident_perimeter",
          "restricted_forest",
          "alert_zone",
        ])
        .default("alert_zone"),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      radiusMeters: z.number().min(100).max(100_000),
    })
    .strict(),
]);

const patchAreaSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("geofence_status"),
      geofenceId: z.string().trim().min(1),
      isActive: z.boolean(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("responder_division"),
      responderId: z.string().uuid(),
      division: z.string().trim().min(2).max(120),
    })
    .strict(),
]);

export async function GET() {
  const auth = await requireAuth(["ADMIN", "OFFICER"]);
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const data = await listDivisionsAndGeofences();
    return NextResponse.json(
      { success: true, ...data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[ADMIN AREAS GET ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to load forest divisions and geofences." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = createAreaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid division or geofence payload.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.kind === "division") {
      const division = await upsertDivisionRecord(parsed.data);
      return NextResponse.json(
        {
          success: true,
          message: `Forest division '${division.name}' saved.`,
          division,
        },
        { status: 201 },
      );
    }

    const geofence = await createCircularGeofenceRecord(parsed.data);
    return NextResponse.json(
      {
        success: true,
        message: `PostGIS geofence '${geofence.name}' created.`,
        geofence,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[ADMIN AREAS POST ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to create operational area." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = patchAreaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid operational area update.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.kind === "geofence_status") {
      const updated = await toggleGeofenceActiveRecord(
        parsed.data.geofenceId,
        parsed.data.isActive,
      );
      if (!updated) {
        return NextResponse.json(
          { success: false, message: "Geofence not found." },
          { status: 404 },
        );
      }
      return NextResponse.json({
        success: true,
        message: `Geofence ${updated.isActive ? "activated" : "paused"}.`,
        geofence: updated,
      });
    }

    const responder = await prisma.responderProfile.update({
      where: { id: parsed.data.responderId },
      data: { division: parsed.data.division },
      select: { id: true, division: true, designation: true, status: true },
    });
    return NextResponse.json({
      success: true,
      message: "Responder division updated.",
      responder,
    });
  } catch (error) {
    console.error("[ADMIN AREAS PATCH ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to update operational area." },
      { status: 500 },
    );
  }
}
