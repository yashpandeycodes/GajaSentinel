import { NextResponse } from "next/server";
import { getAIRuntime } from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { jobId } = await context.params;
  const runtime = getAIRuntime();
  await runtime.ensureQueueConnected().catch(() => false);
  const result = await runtime.jobQueue.getJobStatus(jobId);

  const status = result.success
    ? 200
    : result.error?.statusCode === 404
      ? 404
      : 400;

  return NextResponse.json(result, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

