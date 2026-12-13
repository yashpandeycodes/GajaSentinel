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
  const auth = await requireAuth();
  if (!auth.authorized) {
    return auth.response;
  }

  const config = loadAIConfig();
  const requestId = generateAIRequestId("voice-upload");

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request must be multipart/form-data containing an audio file.",
          retryable: false,
          statusCode: 400,
        },
        model: config.multimodalModel,
        processingTime: 0,
        requestId,
      }),
      { status: 400 },
    );
  }

  const fileEntry = formData.get("file");
  if (!fileEntry || typeof fileEntry === "string") {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Missing audio file field 'file'.",
          retryable: false,
          statusCode: 400,
        },
        model: config.multimodalModel,
        processingTime: 0,
        requestId,
      }),
      { status: 400 },
    );
  }

  const clientPathField =
    formData.get("filePath") ?? formData.get("localPath") ?? formData.get("path");
  const reportId =
    typeof formData.get("reportId") === "string"
      ? String(formData.get("reportId")).trim() || undefined
      : undefined;
  const divisionId =
    typeof formData.get("divisionId") === "string"
      ? String(formData.get("divisionId")).trim() || undefined
      : undefined;
  const expectedLanguageHint =
    typeof formData.get("expectedLanguageHint") === "string"
      ? String(formData.get("expectedLanguageHint")).trim() || undefined
      : undefined;
  const locationContext =
    typeof formData.get("locationContext") === "string"
      ? String(formData.get("locationContext")).trim() || undefined
      : undefined;
  const mode =
    typeof formData.get("mode") === "string" &&
    String(formData.get("mode")).toLowerCase() === "async"
      ? "async"
      : "sync";

  const arrayBuffer = await fileEntry.arrayBuffer();
  const bytes = Buffer.from(arrayBuffer);

  const runtime = getAIRuntime();
  await runtime.ensureQueueConnected().catch(() => false);

  const context = {
    requestId,
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
    reportId,
    divisionId,
  };

  const queued = await runtime.sightingVoicePipeline.ingestAndQueue(
    {
      bytes,
      declaredMimeType: fileEntry.type || null,
      originalFilename: fileEntry.name || null,
      clientFilePathAttempt:
        typeof clientPathField === "string" ? clientPathField : null,
      reportId,
      divisionId,
      expectedLanguageHint,
      locationContext,
    },
    context,
  );

  if (!queued.success || !queued.data) {
    return NextResponse.json(queued, { status: 400 });
  }

  if (
    reportId &&
    process.env.DATABASE_URL?.trim() &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      reportId,
    )
  ) {
    await import("@/lib/prisma")
      .then(({ prisma }) =>
        prisma.sightingReport.updateMany({
          where: {
            id: reportId,
            ...(auth.user.role === "CITIZEN" ? { reporterId: auth.user.id } : {}),
          },
          data: { audioUrl: queued.data!.storedObject.storageUri },
        }),
      )
      .catch(() => {});
  }

  if (mode === "async") {
    const job = await runtime.jobQueue.enqueue(
      {
        jobType: "SIGHTING_VOICE_PIPELINE",
        payload: {
          evidenceId: queued.data.evidenceId,
          expectedLanguageHint,
          locationContext,
        },
        dedupeKey: `voice-evidence:${queued.data.evidenceId}`,
      },
      context,
    );

    return NextResponse.json(
      {
        ...queued,
        data: {
          ...queued.data,
          jobId: job.data?.jobId ?? null,
        },
      },
      {
        status: 202,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  // Non-blocking sync flow: preserves audio and returns FAILED status if Gemini is unavailable
  const analyzed = await runtime.sightingVoicePipeline.runAnalysisForEvidence(
    queued.data.evidenceId,
    { expectedLanguageHint, locationContext, context },
  );

  return NextResponse.json(analyzed, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (!auth.authorized) {
    return auth.response;
  }

  const startedAt = Date.now();
  const config = loadAIConfig();
  const requestId = generateAIRequestId("voice-status");
  const url = new URL(request.url);
  const evidenceId = url.searchParams.get("evidenceId")?.trim();
  const reportId = url.searchParams.get("reportId")?.trim();

  if (!evidenceId && !reportId) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide evidenceId or reportId query parameter.",
          retryable: false,
          statusCode: 400,
        },
        model: config.multimodalModel,
        processingTime: Date.now() - startedAt,
        requestId,
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const privileged = auth.user.role === "OFFICER" || auth.user.role === "ADMIN";

  if (evidenceId) {
    const record = await runtime.sightingVoicePipeline.workflowStore.getByEvidenceId(
      evidenceId,
    );
    if (!record || (!privileged && record.reporterUserId !== auth.user.id)) {
      return NextResponse.json(
        createAIErrorResponse({
          error: {
            code: "VALIDATION_ERROR",
            message: "Voice evidence record not found.",
            retryable: false,
            statusCode: 404,
          },
          model: config.multimodalModel,
          processingTime: Date.now() - startedAt,
          requestId,
        }),
        { status: 404 },
      );
    }

    if (record.workflowStatus === "FAILED") {
      return NextResponse.json(
        {
          ...createAIErrorResponse({
            error: {
              code: "UPSTREAM_ERROR",
              message: record.errorMessage ?? "Voice analysis failed.",
              retryable: true,
              statusCode: 502,
            },
            model: record.modelName,
            processingTime: Date.now() - startedAt,
            requestId: record.requestId,
          }),
          data: record,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      createAISuccessResponse({
        data: record,
        model: record.modelName,
        processingTime: Date.now() - startedAt,
        requestId: record.requestId,
        status:
          record.workflowStatus === "COMPLETED"
            ? "REQUIRES_REVIEW"
            : record.workflowStatus === "ANALYSING"
              ? "PROCESSING"
              : "QUEUED",
      }),
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const records = (
    await runtime.sightingVoicePipeline.workflowStore.listByReportId(reportId!)
  ).filter((r) => privileged || r.reporterUserId === auth.user.id);

  return NextResponse.json(
    createAISuccessResponse({
      data: { reportId, records, count: records.length },
      model: config.multimodalModel,
      processingTime: Date.now() - startedAt,
      requestId,
    }),
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

