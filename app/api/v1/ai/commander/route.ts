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
  const divisionId = url.searchParams.get("divisionId")?.trim() || "div-similipal";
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

  const runtime = getAIRuntime();
  const res = await runtime.forestCommander.evaluateSituation(body as never, {
    userId: auth.user.id,
    role: auth.user.role,
    divisionId:
      typeof (body as { divisionId?: unknown }).divisionId === "string"
        ? String((body as { divisionId: string }).divisionId)
        : "div-similipal",
    allowSensitiveTeamGps: true,
  });

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 502,
    headers: { "Cache-Control": "no-store" },
  });
}

