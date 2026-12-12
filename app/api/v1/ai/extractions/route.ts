import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
  type AIResponse,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

function mapErrorStatus(response: AIResponse<unknown>): number {
  if (response.success) return 200;
  switch (response.error?.code) {
    case "VALIDATION_ERROR":
      return 400;
    case "INVALID_API_KEY":
    case "UNAUTHORIZED":
      return 401;
    case "RATE_LIMITED":
    case "QUOTA_EXCEEDED":
      return 429;
    case "GEMINI_NOT_CONFIGURED":
    case "MODEL_UNAVAILABLE":
      return 503;
    case "TIMEOUT":
      return 504;
    default:
      return 502;
  }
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
        model: config.defaultModel,
        processingTime: 0,
        requestId: generateAIRequestId("unified"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const res = await runtime.unifiedIntelligence.extract(body as never, {
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
  });

  return NextResponse.json(res, {
    status: mapErrorStatus(res),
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
  const requestId = generateAIRequestId("unified-get");
  const url = new URL(request.url);
  const extractionId = url.searchParams.get("extractionId")?.trim();
  const reportId = url.searchParams.get("reportId")?.trim();
  const incidentId = url.searchParams.get("incidentId")?.trim();

  if (!extractionId && !reportId && !incidentId) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide extractionId, reportId, or incidentId query parameter.",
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

  if (extractionId) {
    const extraction = await runtime.unifiedIntelligence.getByExtractionId(extractionId);
    if (!extraction) {
      return NextResponse.json(
        createAIErrorResponse({
          error: {
            code: "VALIDATION_ERROR",
            message: `Extraction "${extractionId}" was not found.`,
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
        data: extraction,
        model: extraction.modelName,
        processingTime: Date.now() - startedAt,
        requestId: extraction.requestId,
        status: "REQUIRES_REVIEW",
      }),
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const extractions = reportId
    ? await runtime.unifiedIntelligence.listByReportId(reportId)
    : await runtime.unifiedIntelligence.listByIncidentId(incidentId!);

  return NextResponse.json(
    createAISuccessResponse({
      data: {
        ...(reportId ? { reportId } : { incidentId }),
        extractions,
        count: extractions.length,
      },
      model: config.defaultModel,
      processingTime: Date.now() - startedAt,
      requestId,
    }),
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

