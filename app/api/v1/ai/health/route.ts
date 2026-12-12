import { NextResponse } from "next/server";
import { getAIRuntime } from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

export async function GET() {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const runtime = getAIRuntime();
  const health = await runtime.geminiClient.checkHealth();
  await runtime.auditService.recordOperation({
    operation: "HEALTH_CHECK",
    response: health,
    context: {
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
    },
    requiresHumanApproval: false,
    outputSummary: health.data?.healthStatus ?? "unknown",
  });

  const httpStatus = health.success
    ? 200
    : health.error?.code === "RATE_LIMITED" || health.error?.code === "QUOTA_EXCEEDED"
      ? 429
      : health.error?.code === "TIMEOUT"
        ? 504
        : 503;

  return NextResponse.json(health, {
    status: httpStatus,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

