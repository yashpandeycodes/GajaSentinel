import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

const ExecuteToolsRequestSchema = z
  .object({
    taskPrompt: z.string().trim().min(5).max(8000),
    divisionId: z.string().trim().min(1).max(100).default("div-similipal"),
    allowSensitiveTeamGps: z.boolean().default(true),
    maxToolRounds: z.number().int().min(1).max(8).default(5),
    maxToolCalls: z.number().int().min(1).max(20).default(12),
  })
  .strict();

export async function GET() {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const runtime = getAIRuntime();
  const config = loadAIConfig();
  const tools = runtime.controlledToolRegistry.listToolNames();
  const recentAuditTrail =
    await runtime.controlledToolRegistry.auditStore.listRecent(25);

  return NextResponse.json(
    createAISuccessResponse({
      data: {
        tools,
        toolCount: tools.length,
        recentAuditTrail,
      },
      model: config.planningModel,
      processingTime: Date.now() - startedAt,
      requestId: generateAIRequestId("tmeta"),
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
  const parsed = ExecuteToolsRequestSchema.safeParse(body);
  const config = loadAIConfig();

  if (!parsed.success) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid controlled tool execution request.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.flatten(),
        },
        model: config.planningModel,
        processingTime: 0,
        requestId: generateAIRequestId("tloop"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const res = await runtime.controlledToolExecutor.executeTaskWithTools({
    taskPrompt: parsed.data.taskPrompt,
    maxToolRounds: parsed.data.maxToolRounds,
    maxToolCalls: parsed.data.maxToolCalls,
    caller: {
      userId: auth.user.id,
      role: auth.user.role,
      divisionId: parsed.data.divisionId,
      allowSensitiveTeamGps: parsed.data.allowSensitiveTeamGps,
    },
  });

  return NextResponse.json(res, {
    status: res.success ? 200 : res.error?.statusCode ?? 502,
    headers: { "Cache-Control": "no-store" },
  });
}

