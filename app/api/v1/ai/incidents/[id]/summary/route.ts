import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
  type IncidentSummarizationInput,
} from "@/lib/ai";
import {
  buildFallbackIncidentSummary,
  isFallbackEligibleError,
} from "@/lib/ai/services/fallback-intelligence";
import { requireAuth } from "@/lib/authorization";

async function hydrateIncidentInputFromDb(
  incidentId: string,
  triggerReason: IncidentSummarizationInput["triggerReason"],
): Promise<IncidentSummarizationInput | null> {
  const { prisma } = await import("@/lib/prisma");
  const incident = await prisma.incident.findUnique({
    where: { id: incidentId },
    include: {
      verifiedBy: { select: { id: true, name: true } },
      reports: {
        orderBy: { createdAt: "asc" },
        include: {
          analyses: {
            orderBy: { createdAt: "desc" },
          },
        },
      },
      assignments: {
        orderBy: { createdAt: "asc" },
        include: {
          responder: {
            include: {
              user: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  if (!incident) return null;

  const isVerified =
    Boolean(incident.verifiedAt) ||
    ["VERIFIED", "RESPONSE_PLANNED", "RESPONDING", "ESCALATED", "RESOLVED", "CLOSED"].includes(
      incident.status,
    );

  return {
    incidentId: incident.id,
    title: incident.title,
    status: incident.status,
    verificationStatus: isVerified ? "OFFICER_VERIFIED" : "UNVERIFIED",
    riskLevel: incident.riskLevel,
    verified: isVerified,
    verifiedAt: incident.verifiedAt?.toISOString() ?? null,
    verifiedByName: incident.verifiedBy?.name,
    elephantCountVerified: isVerified ? incident.elephantCount : null,
    location: { lat: incident.latitude, lng: incident.longitude },
    village: incident.village ?? undefined,
    district: incident.district ?? undefined,
    triggerReason,
    reports: incident.reports.map((r) => ({
      reportId: r.id,
      description: r.description,
      status: r.status,
      observedAt: r.observedAt.toISOString(),
      elephantCount: r.elephantCount,
      sourceType: "CITIZEN_REPORT",
    })),
    unifiedExtractions: [],
    imageAnalyses: incident.reports.flatMap((r) =>
      r.analyses
        .filter((a) => a.summary)
        .map((a) => ({
          evidenceId: a.id,
          possibleElephantPresent: a.elephantDetected,
          approximateCount: a.elephantCount,
          summary: a.summary!,
          observedAt: a.createdAt.toISOString(),
        })),
    ),
    voiceTranscripts: [],
    nearbySettlements: [],
    assignments: incident.assignments.map((a) => ({
      assignmentId: a.id,
      responderName: a.responder.user.name,
      status: a.status,
      updatedAt: a.updatedAt.toISOString(),
    })),
    historicalEvents: [
      {
        timestamp: incident.createdAt.toISOString(),
        event: `Incident "${incident.title}" created (${incident.status})`,
        category: "INCIDENT",
        verified: isVerified,
      },
      ...(incident.verifiedAt
        ? [
            {
              timestamp: incident.verifiedAt.toISOString(),
              event: `Verified by ${incident.verifiedBy?.name ?? "Forest Officer"}`,
              category: "VERIFICATION",
              verified: true,
            },
          ]
        : []),
    ],
    timelineNotes: [],
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const { id } = await context.params;
  const runtime = getAIRuntime();
  const history = await runtime.incidentSummarization.listSummaryHistory(id);
  const config = loadAIConfig();

  if (history.length === 0) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: `No AI summary found yet for incident "${id}". POST to generate one.`,
          retryable: false,
          statusCode: 404,
        },
        model: config.defaultModel,
        processingTime: Date.now() - startedAt,
        requestId: generateAIRequestId("sum-get"),
      }),
      { status: 404 },
    );
  }

  const latest = history[0]!;
  return NextResponse.json(
    createAISuccessResponse({
      data: {
        incidentId: id,
        latest,
        history,
        versionCount: history.length,
      },
      model: latest.modelName,
      processingTime: Date.now() - startedAt,
      requestId: generateAIRequestId("sum-get"),
    }),
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const config = loadAIConfig();
  const mode = body.mode === "async" ? "async" : "sync";
  const triggerReason =
    typeof body.triggerReason === "string"
      ? (body.triggerReason as IncidentSummarizationInput["triggerReason"])
      : "MANUAL_REGENERATION";

  let summaryInput: Record<string, unknown>;
  if (typeof body.title === "string" && Array.isArray(body.reports)) {
    summaryInput = { ...body, incidentId: id };
  } else {
    const hydrated = await hydrateIncidentInputFromDb(id, triggerReason).catch(
      () => null,
    );
    if (!hydrated) {
      return NextResponse.json(
        createAIErrorResponse({
          error: {
            code: "VALIDATION_ERROR",
            message: `Incident "${id}" not found and no summary payload provided.`,
            retryable: false,
            statusCode: 404,
          },
          model: config.defaultModel,
          processingTime: 0,
          requestId: generateAIRequestId("sum"),
        }),
        { status: 404 },
      );
    }
    summaryInput = hydrated as unknown as Record<string, unknown>;
  }

  const runtime = getAIRuntime();
  await runtime.ensureQueueConnected().catch(() => false);

  const ctx = {
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
    incidentId: id,
  };

  if (mode === "async") {
    const job = await runtime.jobQueue.enqueue(
      {
        jobType: "INCIDENT_SUMMARIZATION",
        payload: summaryInput as IncidentSummarizationInput,
      },
      ctx,
    );
    return NextResponse.json(job, {
      status: job.success ? 202 : 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const res = await runtime.incidentSummarization.summarize(
    summaryInput as IncidentSummarizationInput,
    ctx,
  );

  if (!res.success && isFallbackEligibleError(res.error)) {
    const reason = res.error?.code ?? "UPSTREAM_ERROR";
    const fallback = buildFallbackIncidentSummary(
      summaryInput as IncidentSummarizationInput,
      reason,
    );
    const wrapped = createAISuccessResponse({
      data: fallback,
      model: fallback.modelName,
      processingTime: res.processingTime,
      requestId: res.requestId,
      status: "REQUIRES_REVIEW",
    });
    await runtime.auditService.recordOperation({
      operation: "INCIDENT_SUMMARIZATION",
      response: wrapped,
      context: ctx,
      requiresHumanApproval: true,
      outputSummary: `fallback summary (${reason}) incident=${id}`,
    });
    return NextResponse.json(
      {
        ...wrapped,
        fallbackUsed: true,
        fallbackReason: reason,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      ...res,
      fallbackUsed: false,
    },
    {
      status: res.success ? 200 : res.error?.statusCode ?? 502,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
