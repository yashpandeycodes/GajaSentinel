import { NextResponse } from "next/server";
import {
  createAISuccessResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

/**
 * AI Audit Logs & Fallback Status endpoint (`GET /api/v1/ai/audit`).
 * Exposes operation audit records, Forest Commander plan audit history,
 * persisted Supabase `AIAnalysis` rows, and sanitized Gemini configuration state.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const requestId = generateAIRequestId("audit-get");
  const config = loadAIConfig();
  const url = new URL(request.url);
  const incidentId = url.searchParams.get("incidentId")?.trim() || undefined;
  const limitParam = Number(url.searchParams.get("limit") ?? "30");
  const limit = Number.isFinite(limitParam)
    ? Math.max(1, Math.min(100, Math.round(limitParam)))
    : 30;

  const runtime = getAIRuntime();
  const [operationAudits, commanderAudits, persistedAnalyses] = await Promise.all([
    runtime.auditService.listRecentAudits(limit),
    runtime.forestCommander.store.listCommanderAudits(incidentId),
    prisma.aIAnalysis
      .findMany({
        orderBy: { createdAt: "desc" },
        take: limit,
        select: {
          id: true,
          reportId: true,
          modelName: true,
          status: true,
          elephantDetected: true,
          elephantCount: true,
          confidence: true,
          riskLevel: true,
          summary: true,
          errorMessage: true,
          requiresHumanVerification: true,
          createdAt: true,
          completedAt: true,
        },
      })
      .catch(() => []),
  ]);

  return NextResponse.json(
    createAISuccessResponse({
      data: {
        operationAudits,
        commanderAudits,
        persistedAnalyses,
        geminiStatus: {
          configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          defaultModel: config.defaultModel,
          planningModel: config.planningModel,
          multimodalModel: config.multimodalModel,
          fallbackPolicy: "deterministic_rule_based_on_upstream_error",
        },
      },
      model: config.defaultModel,
      processingTime: Date.now() - startedAt,
      requestId,
    }),
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
