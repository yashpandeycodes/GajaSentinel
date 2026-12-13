import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/authorization";
import { mergeOpsMetadata, recordGovernanceAudit } from "@/lib/pg-operational-store";

const overrideSchema = z.object({
  reportId: z.string().trim().min(1),
  incidentId: z.string().trim().optional(),
  species: z.string().trim().max(120).optional(),
  elephantCount: z.number().int().min(0).max(500).optional(),
  correctedTranscript: z.string().trim().max(4000).optional(),
  duplicateOverride: z
    .enum(["CONFIRMED_DUPLICATE", "NOT_DUPLICATE"])
    .optional(),
  officerComment: z.string().trim().min(2).max(2000),
});

export async function POST(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = overrideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid AI override payload.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const nowIso = new Date().toISOString();
  const aiOverrides = {
    ...(input.species !== undefined ? { species: input.species } : {}),
    ...(input.elephantCount !== undefined
      ? { elephantCount: input.elephantCount }
      : {}),
    ...(input.correctedTranscript !== undefined
      ? { correctedTranscript: input.correctedTranscript }
      : {}),
    ...(input.duplicateOverride !== undefined
      ? { duplicateOverride: input.duplicateOverride }
      : {}),
    officerComment: input.officerComment,
    overriddenBy: auth.user.name,
    overriddenById: auth.user.id,
    overriddenAtIso: nowIso,
  };

  await mergeOpsMetadata({
    entityKind: "report",
    entityId: input.reportId,
    patch: { aiOverrides },
    updatedBy: auth.user.id,
  });

  if (input.incidentId) {
    await mergeOpsMetadata({
      entityKind: "incident",
      entityId: input.incidentId,
      patch: { latestAiOverride: aiOverrides },
      updatedBy: auth.user.id,
    }).catch(() => {});
  }

  await recordGovernanceAudit({
    category: "VERIFICATION",
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    action: "AI_INTERPRETATION_OVERRIDDEN",
    targetId: input.reportId,
    details: aiOverrides,
  }).catch(() => {});

  return NextResponse.json({
    success: true,
    reportId: input.reportId,
    aiOverrides,
  });
}
