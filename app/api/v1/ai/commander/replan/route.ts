import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
} from "@/lib/ai";
import {
  buildFallbackCommanderPlan,
  isFallbackEligibleError,
} from "@/lib/ai/services/fallback-intelligence";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";
import type { PatrolCandidateScore } from "@/src/contracts/ai.contract";

const replanRequestSchema = z
  .object({
    incidentId: z.string().trim().min(1),
    divisionId: z.string().trim().min(1).default("Odisha Forest Division"),
    triggerReason: z
      .enum([
        "ROUTE_OBSTRUCTED",
        "PATROL_STATUS_CHANGED",
        "RISK_LEVEL_CHANGED",
        "REGENERATION",
      ])
      .default("ROUTE_OBSTRUCTED"),
    officerGuidance: z.string().trim().max(1000).optional(),
    obstructionNote: z.string().trim().max(500).optional(),
    allowFallback: z.boolean().default(true),
  })
  .strict();

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) *
      Math.cos(toRad(b.lat)) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/**
 * Dynamic Replanning endpoint (`POST /api/v1/ai/commander/replan`):
 * Evaluates operational changes (road obstructions, responder unavailability/rejection,
 * risk escalation), supersedes prior unapproved plans, broadcasts `ai:plan:revised`
 * over Socket.IO, and gracefully degrades to deterministic candidate ranking if
 * Gemini is unavailable or throttled.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const requestId = generateAIRequestId("replan");
  const config = loadAIConfig();
  const body = await request.json().catch(() => null);
  const parsed = replanRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid dynamic replanning request.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.flatten(),
        },
        model: config.planningModel,
        processingTime: Date.now() - startedAt,
        requestId,
      }),
      { status: 400 },
    );
  }

  const {
    incidentId,
    divisionId,
    triggerReason,
    officerGuidance,
    obstructionNote,
    allowFallback,
  } = parsed.data;

  const combinedGuidance = [
    officerGuidance,
    obstructionNote ? `Reported obstruction context: ${obstructionNote}` : undefined,
  ]
    .filter(Boolean)
    .join(" | ");

  const runtime = getAIRuntime();
  const primaryRes = await runtime.forestCommander.evaluateSituation(
    {
      incidentId,
      divisionId,
      triggerReason,
      ...(combinedGuidance ? { officerGuidance: combinedGuidance } : {}),
    },
    {
      userId: auth.user.id,
      role: auth.user.role,
      divisionId,
      allowSensitiveTeamGps: true,
      requestId,
    },
  );

  if (primaryRes.success && primaryRes.data) {
    return NextResponse.json(
      {
        ...primaryRes,
        fallbackUsed: false,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!allowFallback || !isFallbackEligibleError(primaryRes.error)) {
    return NextResponse.json(primaryRes, {
      status: primaryRes.error?.statusCode ?? 502,
      headers: { "Cache-Control": "no-store" },
    });
  }

  // Deterministic fallback replanning using live Supabase incident + responder roster
  const incident = await prisma.incident.findUnique({
    where: { id: incidentId },
    select: {
      id: true,
      title: true,
      description: true,
      latitude: true,
      longitude: true,
      riskLevel: true,
      status: true,
      verifiedAt: true,
    },
  });

  if (!incident) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: `Incident "${incidentId}" not found.`,
          retryable: false,
          statusCode: 404,
        },
        model: "deterministic-fallback",
        processingTime: Date.now() - startedAt,
        requestId,
      }),
      { status: 404 },
    );
  }

  const responders = await prisma.responderProfile.findMany({
    where: { user: { isActive: true, role: "RESPONDER" } },
    include: {
      user: { select: { name: true } },
      assignments: {
        where: { status: { in: ["PENDING", "ACCEPTED", "EN_ROUTE", "ON_SITE"] } },
        select: { id: true },
      },
    },
  });

  const candidates: PatrolCandidateScore[] = responders
    .map((r): PatrolCandidateScore => {
      const hasCoords = r.currentLatitude !== null && r.currentLongitude !== null;
      const dist = hasCoords
        ? haversineMeters(
            { lat: incident.latitude, lng: incident.longitude },
            { lat: r.currentLatitude!, lng: r.currentLongitude! },
          )
        : 12_000;
      const eligible = r.status === "AVAILABLE" && r.assignments.length === 0;
      const eta = Math.max(2, Math.round((dist / 1000 / 35) * 60));
      const score = eligible
        ? Math.max(15, Math.min(98, Math.round(100 - dist / 300)))
        : 0;
      return {
        responderId: r.id,
        teamName: `${r.user.name} (${r.division ?? divisionId})`,
        divisionId: r.division ?? divisionId,
        status:
          r.status === "AVAILABLE"
            ? "available"
            : r.status === "EN_ROUTE"
              ? "dispatched"
              : r.status === "ON_SITE"
                ? "on_scene"
                : r.status === "OFF_DUTY"
                  ? "offline"
                  : "unavailable",
        eligible,
        ...(!eligible ? { disqualificationReason: `Unit status is ${r.status}` } : {}),
        suitabilityScore: score,
        distanceMeters: dist,
        estimatedTravelMinutes: eta,
        isStraightLineApprox: true,
        distanceLabel: `~${(dist / 1000).toFixed(1)} km (straight-line approx)`,
        routeFeasible: true,
        obstructedByIds: [],
        activeAssignmentCount: r.assignments.length,
        maxWorkload: 2,
        reasons: [
          eligible ? "Available patrol unit" : `Unavailable (${r.status})`,
          `Straight-line approx ${(dist / 1000).toFixed(1)} km (~${eta} min)`,
          ...(obstructionNote ? [`Reassessed for: ${obstructionNote}`] : []),
        ],
      };
    })
    .sort((a, b) => b.suitabilityScore - a.suitabilityScore);

  const existingPlans = await runtime.forestCommander.store.listPlansByIncident(incident.id);
  const triggerEventId = `evt-replan-${crypto.randomUUID()}`;
  const fallbackReason = primaryRes.error?.code ?? "UPSTREAM_ERROR";

  const fallbackPlan = buildFallbackCommanderPlan({
    incidentId: incident.id,
    incidentTitle: incident.title,
    incidentDescription: incident.description ?? incident.title,
    divisionId,
    priority:
      incident.riskLevel === "CRITICAL"
        ? "critical"
        : incident.riskLevel === "HIGH"
          ? "high"
          : incident.riskLevel === "LOW"
            ? "low"
            : "medium",
    verified:
      Boolean(incident.verifiedAt) ||
      ["VERIFIED", "RESPONSE_PLANNED", "RESPONDING", "ESCALATED"].includes(
        incident.status,
      ),
    triggerEventId,
    triggerReason,
    candidates,
    existingPlansCount: existingPlans.length,
    obstructions: obstructionNote
      ? [{ id: "reported-obstruction", description: obstructionNote, severity: "high" }]
      : [],
    reason: fallbackReason,
  });

  const now = new Date().toISOString();
  for (const prev of existingPlans) {
    if (prev.approvalStatus === "PENDING_REVIEW") {
      await runtime.forestCommander.store.updatePlanStatus({
        planId: prev.planId,
        approvalStatus: "SUPERSEDED",
        supersededByPlanId: fallbackPlan.planId,
        updatedAt: now,
      });
    }
  }

  await runtime.forestCommander.store.savePlan(fallbackPlan);
  await runtime.forestCommander.store.saveCommanderAudit({
    auditId: `caud-${crypto.randomUUID()}`,
    planId: fallbackPlan.planId,
    incidentId: fallbackPlan.incidentId,
    divisionId: fallbackPlan.divisionId,
    triggerEventId,
    modelName: fallbackPlan.modelName,
    promptVersion: fallbackPlan.promptVersion,
    approvalStatus: "PENDING_REVIEW",
    toolCallsUsed: 0,
    createdAt: now,
    updatedAt: now,
  });

  const wrapped = createAISuccessResponse({
    data: fallbackPlan,
    model: fallbackPlan.modelName,
    processingTime: Date.now() - startedAt,
    requestId,
    status: "REQUIRES_REVIEW",
  });

  await runtime.auditService.recordOperation({
    operation: "AI_COMMANDER",
    response: wrapped,
    context: {
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      incidentId: incident.id,
      divisionId,
    },
    requiresHumanApproval: true,
    outputSummary: `fallback replan (${fallbackReason}) trigger=${triggerReason} planId=${fallbackPlan.planId}`,
  });

  void publishRealtimeDomainEvent({
    eventName: "ai:plan:revised",
    divisionId,
    actorUserId: auth.user.id,
    payload: {
      planId: fallbackPlan.planId,
      incidentId: fallbackPlan.incidentId,
      requiresOfficerApproval: true,
      triggerReason: `${triggerReason} (${fallbackReason} fallback)`,
      recommendedCandidates: candidates.slice(0, 5).map((c) => ({
        responderId: c.responderId,
        teamName: c.teamName,
        suitabilityScore: c.suitabilityScore,
        distanceMeters: c.distanceMeters,
        estimatedTravelMinutes: c.estimatedTravelMinutes,
        isStraightLineApprox: c.isStraightLineApprox,
        reasons: c.reasons,
      })),
    },
  });

  return NextResponse.json(
    {
      ...wrapped,
      fallbackUsed: true,
      fallbackReason,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
