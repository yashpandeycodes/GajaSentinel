import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

export async function POST(
  request: Request,
  context: { params: Promise<{ planId: string }> },
) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { planId } = await context.params;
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
        requestId: generateAIRequestId("cdec"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const res = await runtime.forestCommander.recordOfficerDecision({
    planId,
    rawDecision: body as never,
    officerId: auth.user.id,
  });

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 400,
    headers: { "Cache-Control": "no-store" },
  });
}

