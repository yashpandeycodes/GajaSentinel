import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

export async function GET(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const config = loadAIConfig();
  const requestId = generateAIRequestId("fcmd-get");
  const url = new URL(request.url);
  const divisionId =
    url.searchParams.get("divisionId")?.trim() || "Odisha Forest Division";
  const incidentId = url.searchParams.get("incidentId")?.trim() || undefined;

  const runtime = getAIRuntime();
  const [situation, planHistory, audits] = await Promise.all([
    runtime.forestCommander.getCurrentSituation({ divisionId, incidentId }),
    incidentId
      ? runtime.forestCommander.store.listPlansByIncident(incidentId)
      : Promise.resolve([]),
    runtime.forestCommander.store.listCommanderAudits(incidentId),
  ]);

  return NextResponse.json(
    createAISuccessResponse({
      data: {
        situation,
        ...(incidentId ? { planHistory } : {}),
        audits,
      },
      model: config.planningModel,
      processingTime: Date.now() - startedAt,
      requestId,
    }),
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const config = loadAIConfig();
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request body must be a JSON object.",
          retryable: false,
          statusCode: 400,
        },
        model: config.planningModel,
        processingTime: 0,
        requestId: generateAIRequestId("fcmd"),
      }),
      { status: 400 },
    );
  }

  const divisionId =
    typeof (body as { divisionId?: unknown }).divisionId === "string"
      ? String((body as { divisionId: string }).divisionId)
      : "Odisha Forest Division";
  const runtime = getAIRuntime();
  const res = await runtime.forestCommander.evaluateSituation(body as never, {
    userId: auth.user.id,
    role: auth.user.role,
    divisionId,
    allowSensitiveTeamGps: true,
  });

  if (
    !res.success &&
    res.error &&
    [
      "GEMINI_NOT_CONFIGURED",
      "INVALID_API_KEY",
      "TIMEOUT",
      "RATE_LIMITED",
      "QUOTA_EXCEEDED",
      "MODEL_UNAVAILABLE",
      "UPSTREAM_ERROR",
      "MALFORMED_RESPONSE",
      "VALIDATION_ERROR",
    ].includes(res.error.code) &&
    typeof (body as { incidentId?: unknown }).incidentId === "string"
  ) {
    // Delegate cleanly to dynamic replan fallback builder using live Supabase state
    const { POST: replanPost } = await import("./replan/route");
    const fallbackReq = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify({
        incidentId: (body as { incidentId: string }).incidentId,
        divisionId,
        triggerReason: "REGENERATION",
        ...(typeof (body as { officerGuidance?: unknown }).officerGuidance === "string"
          ? { officerGuidance: (body as { officerGuidance: string }).officerGuidance }
          : {}),
      }),
    });
    return replanPost(fallbackReq);
  }

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 502,
    headers: { "Cache-Control": "no-store" },
  });
}

