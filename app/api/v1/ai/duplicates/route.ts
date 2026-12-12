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
        model: "hybrid-duplicate-engine",
        processingTime: 0,
        requestId: generateAIRequestId("hdup"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const res = await runtime.duplicateDetection.screenEvidenceHybrid(body as never, {
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
  });

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 400,
    headers: { "Cache-Control": "no-store", "X-AI-Default-Model": config.fastModel },
  });
}

export async function GET(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const requestId = generateAIRequestId("hdup-get");
  const url = new URL(request.url);
  const screeningId = url.searchParams.get("screeningId")?.trim();
  const reportId = url.searchParams.get("reportId")?.trim();
  const evidenceId = url.searchParams.get("evidenceId")?.trim();

  if (!screeningId && !reportId && !evidenceId) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide screeningId, reportId, or evidenceId query parameter.",
          retryable: false,
          statusCode: 400,
        },
        model: "hybrid-duplicate-engine",
        processingTime: Date.now() - startedAt,
        requestId,
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();

  if (screeningId) {
    const found = await runtime.duplicateDetection.screeningStore.getByScreeningId(
      screeningId,
    );
    if (!found) {
      return NextResponse.json(
        createAIErrorResponse({
          error: {
            code: "VALIDATION_ERROR",
            message: `Screening "${screeningId}" was not found.`,
            retryable: false,
            statusCode: 404,
          },
          model: "hybrid-duplicate-engine",
          processingTime: Date.now() - startedAt,
          requestId,
        }),
        { status: 404 },
      );
    }
    return NextResponse.json(
      createAISuccessResponse({
        data: found,
        model: "hybrid-duplicate-engine",
        processingTime: Date.now() - startedAt,
        requestId: found.screeningId,
        status: found.requiresOfficerReview ? "REQUIRES_REVIEW" : "COMPLETED",
      }),
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const screenings = reportId
    ? await runtime.duplicateDetection.screeningStore.listByReportId(reportId)
    : await runtime.duplicateDetection.screeningStore.listByEvidenceId(evidenceId!);

  return NextResponse.json(
    createAISuccessResponse({
      data: {
        ...(reportId ? { reportId } : { evidenceId }),
        screenings,
        count: screenings.length,
      },
      model: "hybrid-duplicate-engine",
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
        requestId: generateAIRequestId("drev"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const res = await runtime.duplicateDetection.reviewScreening(
    body as never,
    auth.user.id,
  );

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 400,
    headers: { "Cache-Control": "no-store" },
  });
}

