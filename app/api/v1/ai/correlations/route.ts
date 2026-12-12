import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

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
        model: config.defaultModel,
        processingTime: 0,
        requestId: generateAIRequestId("stcorr"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const res = await runtime.incidentCorrelation.correlateSpatialTemporal(
    body as never,
    {
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
    },
  );

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 502,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const config = loadAIConfig();
  const requestId = generateAIRequestId("corr-get");
  const url = new URL(request.url);
  const correlationId = url.searchParams.get("correlationId")?.trim();
  const reportId = url.searchParams.get("reportId")?.trim();
  const incidentId = url.searchParams.get("incidentId")?.trim();

  if (!correlationId && !reportId && !incidentId) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide correlationId, reportId, or incidentId query parameter.",
          retryable: false,
          statusCode: 400,
        },
        model: config.defaultModel,
        processingTime: Date.now() - startedAt,
        requestId,
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();

  if (correlationId) {
    const found = await runtime.incidentCorrelation.decisionStore.getByCorrelationId(
      correlationId,
    );
    if (!found) {
      return NextResponse.json(
        createAIErrorResponse({
          error: {
            code: "VALIDATION_ERROR",
            message: `Correlation "${correlationId}" was not found.`,
            retryable: false,
            statusCode: 404,
          },
          model: config.defaultModel,
          processingTime: Date.now() - startedAt,
          requestId,
        }),
        { status: 404 },
      );
    }

    return NextResponse.json(
      createAISuccessResponse({
        data: found,
        model: found.modelName,
        processingTime: Date.now() - startedAt,
        requestId: found.requestId,
        status: found.reviewStatus === "PENDING_REVIEW" ? "REQUIRES_REVIEW" : "COMPLETED",
      }),
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const decisions = reportId
    ? await runtime.incidentCorrelation.decisionStore.listByReportId(reportId)
    : await runtime.incidentCorrelation.decisionStore.listByIncidentId(incidentId!);

  return NextResponse.json(
    createAISuccessResponse({
      data: {
        ...(reportId ? { reportId } : { incidentId }),
        decisions,
        count: decisions.length,
      },
      model: config.defaultModel,
      processingTime: Date.now() - startedAt,
      requestId,
    }),
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request body must be a JSON object.",
          retryable: false,
          statusCode: 400,
        },
        model: "officer-review",
        processingTime: 0,
        requestId: generateAIRequestId("crev"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const res = await runtime.incidentCorrelation.reviewCorrelation(
    body as never,
    auth.user.id,
  );

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 400,
    headers: { "Cache-Control": "no-store" },
  });
}

