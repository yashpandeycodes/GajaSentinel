import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  EnqueueAIJobInputSchema,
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
  const parsed = EnqueueAIJobInputSchema.safeParse(body);
  const config = loadAIConfig();

  if (!parsed.success) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid AI job request payload.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.flatten(),
        },
        model: config.defaultModel,
        processingTime: 0,
        requestId: generateAIRequestId("job"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  await runtime.ensureQueueConnected().catch(() => false);

  const result = await runtime.jobQueue.enqueue(parsed.data, {
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
  });

  return NextResponse.json(result, {
    status: result.success ? 202 : 400,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export async function GET() {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const runtime = getAIRuntime();
  await runtime.ensureQueueConnected().catch(() => false);
  const stats = await runtime.jobQueue.getStats();
  const config = loadAIConfig();

  return NextResponse.json(
    createAISuccessResponse({
      data: stats,
      model: config.defaultModel,
      processingTime: Date.now() - startedAt,
      requestId: generateAIRequestId("queue-stats"),
    }),
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

