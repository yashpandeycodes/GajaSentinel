import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
  type SituationBriefingInput,
} from "@/lib/ai";
import {
  buildFallbackBriefing,
  isFallbackEligibleError,
} from "@/lib/ai/services/fallback-intelligence";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

function mapRiskToPriority(riskLevel: string) {
  switch (riskLevel) {
    case "CRITICAL":
      return "CRITICAL" as const;
    case "HIGH":
      return "HIGH" as const;
    case "LOW":
      return "LOW" as const;
    default:
      return "MEDIUM" as const;
  }
}

async function hydrateBriefingInput(params: {
  divisionId: string;
  shiftWindowLabel?: string;
}): Promise<SituationBriefingInput> {
  const [activeIncidents, pendingReportsCount, responders, recentAlertsCount] =
    await Promise.all([
      prisma.incident.findMany({
        where: { status: { notIn: ["RESOLVED", "CLOSED"] } },
        orderBy: [{ updatedAt: "desc" }],
        take: 30,
        select: {
          id: true,
          title: true,
          description: true,
          latitude: true,
          longitude: true,
          riskLevel: true,
          status: true,
          updatedAt: true,
        },
      }),
      prisma.sightingReport.count({
        where: { status: { in: ["SUBMITTED", "PROCESSING", "PENDING_VERIFICATION"] } },
      }),
      prisma.responderProfile.findMany({
        where: { user: { isActive: true, role: "RESPONDER" } },
        select: { status: true },
      }),
      prisma.notification.count({
        where: { type: "VILLAGE_SAFETY_ALERT" },
      }),
    ]);

  let activeObstructionsCount = 0;
  try {
    const rows = await prisma.$queryRaw<Array<{ cnt: number | string }>>`
      SELECT COUNT(*)::int AS cnt FROM road_obstructions WHERE is_active = TRUE
    `;
    activeObstructionsCount = Number(rows[0]?.cnt ?? 0);
  } catch {
    activeObstructionsCount = 0;
  }

  const availablePatrolCount = responders.filter(
    (r) => r.status === "AVAILABLE",
  ).length;
  const busyPatrolCount = responders.filter(
    (r) => r.status === "ASSIGNED" || r.status === "EN_ROUTE" || r.status === "ON_SITE",
  ).length;

  return {
    divisionId: params.divisionId,
    shiftWindowLabel: params.shiftWindowLabel ?? "Current Operational Shift",
    activeIncidents: activeIncidents.map((inc) => ({
      incidentId: inc.id,
      title: inc.title,
      description: inc.description ?? inc.title,
      latitude: inc.latitude,
      longitude: inc.longitude,
      riskLevel: mapRiskToPriority(inc.riskLevel),
      status: inc.status,
      updatedAt: inc.updatedAt.toISOString(),
    })),
    pendingReportsCount,
    availablePatrolCount,
    busyPatrolCount,
    activeObstructionsCount,
    recentAlertsCount,
  };
}

async function generateDivisionBriefing(params: {
  divisionId: string;
  shiftWindowLabel?: string;
  actorUserId: string;
  actorRole: string;
}) {
  const startedAt = Date.now();
  const requestId = generateAIRequestId("brief");
  const config = loadAIConfig();
  const input = await hydrateBriefingInput({
    divisionId: params.divisionId,
    shiftWindowLabel: params.shiftWindowLabel,
  });

  const runtime = getAIRuntime();
  const aiRes = await runtime.situationBriefing.generateBriefing(input, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    divisionId: params.divisionId,
    requestId,
  });

  if (aiRes.success && aiRes.data) {
    return {
      status: 200,
      body: {
        ...aiRes,
        fallbackUsed: false,
      },
    };
  }

  if (isFallbackEligibleError(aiRes.error)) {
    const reason = aiRes.error?.code ?? "UPSTREAM_ERROR";
    const fallbackData = buildFallbackBriefing(input, reason);
    const wrapped = createAISuccessResponse({
      data: fallbackData,
      model: "deterministic-fallback",
      processingTime: Date.now() - startedAt,
      requestId,
      status: "REQUIRES_REVIEW",
    });

    await runtime.auditService.recordOperation({
      operation: "SITUATION_BRIEFING",
      response: wrapped,
      context: {
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        divisionId: params.divisionId,
      },
      requiresHumanApproval: true,
      outputSummary: `fallback briefing (${reason}) threat=${fallbackData.overallThreatLevel}`,
    });

    return {
      status: 200,
      body: {
        ...wrapped,
        fallbackUsed: true,
        fallbackReason: reason,
      },
    };
  }

  return {
    status: aiRes.error?.statusCode ?? 502,
    body: aiRes ?? createAIErrorResponse({
      error: {
        code: "UPSTREAM_ERROR",
        message: "Situation briefing generation failed.",
        retryable: true,
        statusCode: 502,
      },
      model: config.planningModel,
      processingTime: Date.now() - startedAt,
      requestId,
    }),
  };
}

export async function GET(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const url = new URL(request.url);
  const divisionId =
    url.searchParams.get("divisionId")?.trim() || "Odisha Forest Division";
  const shiftWindowLabel =
    url.searchParams.get("shiftWindowLabel")?.trim() || undefined;

  const result = await generateDivisionBriefing({
    divisionId,
    shiftWindowLabel,
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
  });

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = (await request.json().catch(() => ({}))) as {
    divisionId?: string;
    shiftWindowLabel?: string;
  };

  const divisionId =
    typeof body.divisionId === "string" && body.divisionId.trim().length > 0
      ? body.divisionId.trim()
      : "Odisha Forest Division";
  const shiftWindowLabel =
    typeof body.shiftWindowLabel === "string" && body.shiftWindowLabel.trim().length > 0
      ? body.shiftWindowLabel.trim()
      : undefined;

  const result = await generateDivisionBriefing({
    divisionId,
    shiftWindowLabel,
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
  });

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}
