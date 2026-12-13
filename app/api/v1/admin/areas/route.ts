import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCircularGeofenceRecord,
  createPolygonGeofenceRecord,
  deleteVillageRecord,
  listDivisionsAndGeofences,
  toggleGeofenceActiveRecord,
  upsertDivisionRecord,
  upsertVillageRecord,
} from "@/lib/admin/admin-pg-store";
import { requireAuth } from "@/lib/authorization";
import { recordGovernanceAudit } from "@/lib/pg-operational-store";
import { prisma } from "@/lib/prisma";

const zoneTypeEnum = z.enum([
  "village_buffer",
  "elephant_corridor",
  "incident_perimeter",
  "restricted_forest",
  "alert_zone",
]);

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
      zoneType: zoneTypeEnum.default("alert_zone"),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      radiusMeters: z.number().min(100).max(100_000),
    })
    .strict(),
  z
    .object({
      kind: z.literal("polygon_geofence"),
      name: z.string().trim().min(2).max(120),
      divisionId: z.string().trim().min(2).max(120),
      district: z.string().trim().max(120).optional(),
      zoneType: zoneTypeEnum.default("elephant_corridor"),
      polygonRing: z
        .array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]))
        .min(3)
        .max(100),
    })
    .strict(),
  z
    .object({
      kind: z.literal("village"),
      name: z.string().trim().min(2).max(120),
      divisionId: z.string().trim().min(2).max(120),
      district: z.string().trim().max(120).optional(),
      population: z.coerce.number().int().min(0).max(2_000_000).default(500),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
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
  z
    .object({
      kind: z.literal("village"),
      villageId: z.string().trim().min(1),
      name: z.string().trim().min(2).max(120),
      divisionId: z.string().trim().min(2).max(120),
      district: z.string().trim().max(120).optional(),
      population: z.coerce.number().int().min(0).max(2_000_000).default(500),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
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
      await recordGovernanceAudit({
        category: "AREA_CONFIG",
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "DIVISION_UPSERTED",
        targetId: division.id,
        details: division as unknown as Record<string, unknown>,
      }).catch(() => {});
      return NextResponse.json(
        {
          success: true,
          message: `Forest division '${division.name}' saved.`,
          division,
        },
        { status: 201 },
      );
    }

    if (parsed.data.kind === "village") {
      const village = await upsertVillageRecord(parsed.data);
      await recordGovernanceAudit({
        category: "AREA_CONFIG",
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "VILLAGE_CREATED",
        targetId: village.id,
        details: village as unknown as Record<string, unknown>,
      }).catch(() => {});
      return NextResponse.json(
        {
          success: true,
          message: `Settlement '${village.name}' registered in PostGIS.`,
          village,
        },
        { status: 201 },
      );
    }

    if (parsed.data.kind === "polygon_geofence") {
      const geofence = await createPolygonGeofenceRecord(parsed.data);
      await recordGovernanceAudit({
        category: "AREA_CONFIG",
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "POLYGON_GEOFENCE_CREATED",
        targetId: geofence.id,
        details: { name: geofence.name, divisionId: geofence.divisionId },
      }).catch(() => {});
      return NextResponse.json(
        {
          success: true,
          message: `Polygon PostGIS geofence '${geofence.name}' created.`,
          geofence,
        },
        { status: 201 },
      );
    }

    const geofence = await createCircularGeofenceRecord(parsed.data);
    await recordGovernanceAudit({
      category: "AREA_CONFIG",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "GEOFENCE_CREATED",
      targetId: geofence.id,
      details: { name: geofence.name, divisionId: geofence.divisionId },
    }).catch(() => {});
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

    if (parsed.data.kind === "village") {
      const village = await upsertVillageRecord({
        id: parsed.data.villageId,
        name: parsed.data.name,
        divisionId: parsed.data.divisionId,
        district: parsed.data.district,
        population: parsed.data.population,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
      });
      await recordGovernanceAudit({
        category: "AREA_CONFIG",
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: "VILLAGE_UPDATED",
        targetId: village.id,
        details: village as unknown as Record<string, unknown>,
      }).catch(() => {});
      return NextResponse.json({
        success: true,
        message: `Settlement '${village.name}' updated.`,
        village,
      });
    }

    const responder = await prisma.responderProfile.update({
      where: { id: parsed.data.responderId },
      data: { division: parsed.data.division },
      select: { id: true, division: true, designation: true, status: true },
    });
    await recordGovernanceAudit({
      category: "AREA_CONFIG",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "RESPONDER_DIVISION_ASSIGNED",
      targetId: parsed.data.responderId,
      details: { division: parsed.data.division },
    }).catch(() => {});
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

export async function DELETE(request: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const villageId = url.searchParams.get("villageId")?.trim();
  if (kind !== "village" || !villageId) {
    return NextResponse.json(
      { success: false, message: "Provide kind=village and villageId query parameters." },
      { status: 400 },
    );
  }

  try {
    const deleted = await deleteVillageRecord(villageId);
    if (!deleted) {
      return NextResponse.json(
        { success: false, message: "Village not found." },
        { status: 404 },
      );
    }
    await recordGovernanceAudit({
      category: "AREA_CONFIG",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "VILLAGE_DELETED",
      targetId: villageId,
    }).catch(() => {});
    return NextResponse.json({
      success: true,
      message: "Settlement removed.",
    });
  } catch (error) {
    console.error("[ADMIN AREAS DELETE ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to delete settlement." },
      { status: 500 },
    );
  }
}
