import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/authorization";
import {
  createPatrolTeam,
  listPatrolTeams,
  recordGovernanceAudit,
  updatePatrolTeam,
} from "@/lib/pg-operational-store";
import { prisma } from "@/lib/prisma";

const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(120),
  divisionId: z.string().trim().min(2).max(120),
  leaderResponderId: z.string().trim().nullable().optional(),
  memberResponderIds: z.array(z.string().trim()).max(30).optional(),
  isActive: z.boolean().optional(),
});

const patchTeamSchema = z.object({
  teamId: z.string().trim().min(2),
  name: z.string().trim().min(2).max(120).optional(),
  divisionId: z.string().trim().min(2).max(120).optional(),
  leaderResponderId: z.string().trim().nullable().optional(),
  memberResponderIds: z.array(z.string().trim()).max(30).optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAuth(["OFFICER", "ADMIN", "RESPONDER"]);
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const teams = await listPatrolTeams();
    return NextResponse.json(
      { success: true, teams },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[PATROL TEAMS GET ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to load patrol teams." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = createTeamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid patrol team payload.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const input = parsed.data;
    const team = await createPatrolTeam({
      name: input.name,
      divisionId: input.divisionId,
      leaderResponderId: input.leaderResponderId ?? null,
      memberResponderIds: input.memberResponderIds ?? [],
      isActive: input.isActive ?? true,
      createdBy: auth.user.id,
    });

    if (team.memberResponderIds.length > 0) {
      await prisma.responderProfile
        .updateMany({
          where: { id: { in: team.memberResponderIds } },
          data: { division: team.divisionId },
        })
        .catch(() => {});
    }

    await recordGovernanceAudit({
      category: "PATROL_TEAM",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "PATROL_TEAM_CREATED",
      targetId: team.id,
      details: {
        name: team.name,
        divisionId: team.divisionId,
        memberCount: team.memberResponderIds.length,
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, team }, { status: 201 });
  } catch (error) {
    console.error("[PATROL TEAMS POST ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to create patrol team." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = patchTeamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid patrol team update payload.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const input = parsed.data;
    const team = await updatePatrolTeam(input.teamId, {
      name: input.name,
      divisionId: input.divisionId,
      leaderResponderId: input.leaderResponderId,
      memberResponderIds: input.memberResponderIds,
      isActive: input.isActive,
    });

    if (!team) {
      return NextResponse.json(
        { success: false, message: "Patrol team not found." },
        { status: 404 },
      );
    }

    if (input.divisionId && team.memberResponderIds.length > 0) {
      await prisma.responderProfile
        .updateMany({
          where: { id: { in: team.memberResponderIds } },
          data: { division: team.divisionId },
        })
        .catch(() => {});
    }

    await recordGovernanceAudit({
      category: "PATROL_TEAM",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "PATROL_TEAM_UPDATED",
      targetId: team.id,
      details: {
        divisionId: team.divisionId,
        isActive: team.isActive,
        memberCount: team.memberResponderIds.length,
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, team });
  } catch (error) {
    console.error("[PATROL TEAMS PATCH ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to update patrol team." },
      { status: 500 },
    );
  }
}
