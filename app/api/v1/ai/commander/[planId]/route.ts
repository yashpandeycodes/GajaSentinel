import { NextResponse } from "next/server";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

export async function GET(
  _request: Request,
  context: { params: Promise<{ planId: string }> },
) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const { planId } = await context.params;
  const runtime = getAIRuntime();
  const config = loadAIConfig();
  const requestId = generateAIRequestId("fcmd-detail");

  const plan = await runtime.forestCommander.store.getPlanById(planId);
  if (!plan) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: `Commander plan "${planId}" was not found.`,
          retryable: false,
          statusCode: 404,
        },
        model: config.planningModel,
        processingTime: Date.now() - startedAt,
        requestId,
      }),
      { status: 404 },
    );
  }

  const [history, decisions, audits] = await Promise.all([
    runtime.forestCommander.store.listPlansByIncident(plan.incidentId),
    runtime.forestCommander.store.listDecisionsByPlan(plan.planId),
    runtime.forestCommander.store.listCommanderAudits(plan.incidentId),
  ]);

  return NextResponse.json(
    createAISuccessResponse({
      data: {
        plan,
        planHistory: history,
        officerDecisions: decisions,
        audits,
      },
      model: plan.modelName,
      processingTime: Date.now() - startedAt,
      requestId,
      status: plan.approvalStatus === "PENDING_REVIEW" ? "REQUIRES_REVIEW" : "COMPLETED",
    }),
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

