import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIJobTypeSchema,
  createAIErrorResponse,
  generateAIRequestId,
  getAIRuntime,
  loadAIConfig,
  type AIResponse,
} from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";

const AnalyzeRequestSchema = z.object({
  operation: AIJobTypeSchema,
  payload: z.record(z.string(), z.unknown()),
  context: z
    .object({
      reportId: z.string().trim().min(1).optional(),
      incidentId: z.string().trim().min(1).optional(),
      divisionId: z.string().trim().min(1).optional(),
      modelOverride: z.string().trim().min(1).optional(),
    })
    .optional(),
});

function mapErrorHttpStatus(response: AIResponse<unknown>): number {
  if (response.success) return 200;
  switch (response.error?.code) {
    case "VALIDATION_ERROR":
      return 400;
    case "INVALID_API_KEY":
    case "UNAUTHORIZED":
      return 401;
    case "SAFETY_BLOCKED":
      return 422;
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
  const parsed = AnalyzeRequestSchema.safeParse(body);
  const config = loadAIConfig();

  if (!parsed.success) {
    return NextResponse.json(
      createAIErrorResponse({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid AI analysis request.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.flatten(),
        },
        model: config.defaultModel,
        processingTime: 0,
        requestId: generateAIRequestId("analyze"),
      }),
      { status: 400 },
    );
  }

  const runtime = getAIRuntime();
  const ctx = {
    ...parsed.data.context,
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
  };
  const payload = parsed.data.payload;

  let result: AIResponse<unknown>;
  switch (parsed.data.operation) {
    case "IMAGE_INTELLIGENCE":
      result = await runtime.imageIntelligence.analyzeImage(payload as never, ctx);
      break;
    case "SIGHTING_IMAGE_PIPELINE": {
      const p = payload as {
        evidenceId?: string;
        reporterNotes?: string;
        observedAt?: string;
      };
      result = await runtime.sightingImagePipeline.runAnalysisForEvidence(
        p.evidenceId ?? "",
        { reporterNotes: p.reporterNotes, observedAt: p.observedAt, context: ctx },
      );
      break;
    }
    case "VOICE_INTELLIGENCE":
      result = await runtime.voiceIntelligence.analyzeVoice(payload as never, ctx);
      break;
    case "SIGHTING_VOICE_PIPELINE": {
      const p = payload as {
        evidenceId?: string;
        expectedLanguageHint?: string;
        locationContext?: string;
      };
      result = await runtime.sightingVoicePipeline.runAnalysisForEvidence(
        p.evidenceId ?? "",
        {
          expectedLanguageHint: p.expectedLanguageHint,
          locationContext: p.locationContext,
          context: ctx,
        },
      );
      break;
    }
    case "STRUCTURED_EXTRACTION":
      result = await runtime.structuredExtraction.extract(payload as never, ctx);
      break;
    case "UNIFIED_EXTRACTION":
      result = await runtime.unifiedIntelligence.extract(payload as never, ctx);
      break;
    case "DUPLICATE_DETECTION":
      result = await runtime.duplicateDetection.detectDuplicates(payload as never, ctx);
      break;
    case "INCIDENT_CORRELATION":
      result = await runtime.incidentCorrelation.correlate(payload as never, ctx);
      break;
    case "INCIDENT_SUMMARIZATION":
      result = await runtime.incidentSummarization.summarize(payload as never, ctx);
      break;
    case "AI_COMMANDER":
      result = await runtime.aiCommander.evaluateEvent(payload, ctx);
      break;
    case "AI_PLANNING":
      result = await runtime.aiPlanning.generatePlan(payload as never, ctx);
      break;
    case "SITUATION_BRIEFING":
      result = await runtime.situationBriefing.generateBriefing(payload as never, ctx);
      break;
  }

  return NextResponse.json(result, {
    status: mapErrorHttpStatus(result),
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

