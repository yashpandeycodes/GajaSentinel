import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  parseCommanderEvent,
  shouldTriggerCommanderEvaluation,
} from "../../../../lib/commander";
import {
  CommanderNotConfiguredError,
  getCommanderRuntime,
} from "../../../../lib/commander/server";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  let event;
  try {
    event = parseCommanderEvent(body);
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_EVENT",
            message: "Commander event failed schema validation.",
            issues: err.issues,
          },
        },
        { status: 400 },
      );
    }
    return NextResponse.json(
      {
        error: {
          code: "INVALID_EVENT",
          message: "Unable to validate Commander event.",
        },
      },
      { status: 400 },
    );
  }

  const triggerCheck = shouldTriggerCommanderEvaluation(event);
  if (!triggerCheck.shouldEvaluate) {
    return NextResponse.json(
      {
        status: "IGNORED",
        triggered: false,
        event,
        reason: triggerCheck.reason,
      },
      { status: 200 },
    );
  }

  try {
    const runtime = getCommanderRuntime();
    const orchestrator = runtime.getOrchestrator();
    const result = await orchestrator.handleEvent(event);

    if (result.status === "IGNORED") {
      return NextResponse.json(
        {
          status: "IGNORED",
          triggered: false,
          event: result.event,
          reason: result.reason,
        },
        { status: 200 },
      );
    }

    await runtime.recommendationStore.saveRecommendation(result.recommendation);

    return NextResponse.json(
      {
        status: "EVALUATED",
        triggered: true,
        event: result.event,
        recommendation: result.recommendation,
        toolRoundsUsed: result.toolRoundsUsed,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof CommanderNotConfiguredError) {
      return NextResponse.json(
        {
          error: {
            code: "GEMINI_NOT_CONFIGURED",
            message: err.message,
          },
        },
        { status: 503 },
      );
    }

    return NextResponse.json(
      {
        error: {
          code: "EVALUATION_FAILED",
          message:
            err instanceof Error
              ? err.message
              : "Unexpected error during Commander evaluation.",
        },
      },
      { status: 500 },
    );
  }
}
