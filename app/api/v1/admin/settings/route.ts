import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getOperationalSettings,
  saveOperationalSettings,
} from "@/lib/admin/admin-pg-store";
import { requireAuth } from "@/lib/authorization";
import { recordGovernanceAudit } from "@/lib/pg-operational-store";

const updateSettingsSchema = z
  .object({
    defaultVillageBufferMeters: z.number().int().min(500).max(50_000),
    gpsStaleThresholdSeconds: z.number().int().min(30).max(3600),
    clusterWindowMinutes: z.number().int().min(15).max(1440),
    autoAlertSeverityThreshold: z.enum(["HIGH", "CRITICAL", "MANUAL_ONLY"]),
    redactCitizenCoordinates: z.boolean(),
    requireOfficerApprovalForDispatch: z.boolean(),
    citizenAcknowledgementRequired: z.boolean(),
  })
  .strict();

export async function GET() {
  const auth = await requireAuth(["ADMIN", "OFFICER"]);
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const settings = await getOperationalSettings();
    return NextResponse.json(
      { success: true, settings },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[ADMIN SETTINGS GET ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to load operational settings." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid operational settings.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const settings = await saveOperationalSettings(parsed.data, auth.user.name);
    await recordGovernanceAudit({
      category: "SETTINGS",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "OPERATIONAL_SETTINGS_UPDATED",
      targetId: "default",
      details: parsed.data,
    }).catch(() => {});
    return NextResponse.json({
      success: true,
      message: "Operational settings saved to PostgreSQL.",
      settings,
    });
  } catch (error) {
    console.error("[ADMIN SETTINGS PUT ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to save operational settings." },
      { status: 500 },
    );
  }
}
