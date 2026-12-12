import { z } from "zod";
import { COMMANDER_SYSTEM_INSTRUCTION } from "./prompts/system";
import type { OperationalDataPort } from "./ports/operational-data";
import type {
  AIProvider,
  JsonSchemaObject,
  ProviderMessage,
  ProviderToolResult,
} from "./providers/types";
import {
  CommanderEventSchema,
  type CommanderEvent,
} from "./schemas/events";
import {
  CommanderRecommendationSchema,
  PendingReviewRecommendationSchema,
  type CommanderRecommendation,
} from "./schemas/recommendations";
import { createCommanderToolRegistry } from "./tools/commander-tools";
import type { ToolRegistry } from "./tools/registry";

export const DEFAULT_MAX_TOOL_ROUNDS = 5;

export interface CommanderDependencies {
  provider: AIProvider;
  operationalData: OperationalDataPort;
  toolRegistry?: ToolRegistry;
  maxToolRounds?: number;
}

export type CommanderEvaluationResult =
  | {
      status: "EVALUATED";
      event: CommanderEvent;
      recommendation: CommanderRecommendation;
      toolRoundsUsed: number;
    }
  | {
      status: "IGNORED";
      event: CommanderEvent;
      reason: string;
    };

export interface CommanderOrchestrator {
  /**
   * Evaluates a validated domain event and produces an advisory recommendation.
   * Never executes patrol assignments or publishes community alerts.
   */
  handleEvent(rawEvent: unknown): Promise<CommanderEvaluationResult>;
}

/**
 * Validates an incoming Commander trigger event against the domain schema.
 */
export function parseCommanderEvent(rawEvent: unknown): CommanderEvent {
  return CommanderEventSchema.parse(rawEvent);
}

/**
 * Determines whether a validated event warrants invoking the AI Commander.
 * Unverified citizen/sensor reports and no-op status/risk updates do not invoke the LLM.
 */
export function shouldTriggerCommanderEvaluation(event: CommanderEvent): {
  shouldEvaluate: boolean;
  reason: string;
} {
  switch (event.eventType) {
    case "SIGHTING_VERIFIED":
      return {
        shouldEvaluate: true,
        reason: "Officer-verified sighting requires situation evaluation.",
      };
    case "ROUTE_OBSTRUCTED":
      return {
        shouldEvaluate: true,
        reason: "Route obstruction may affect patrol routing and response options.",
      };
    case "PATROL_STATUS_CHANGED":
      if (event.payload.previousStatus === event.payload.newStatus) {
        return {
          shouldEvaluate: false,
          reason: "Patrol status did not change.",
        };
      }
      return {
        shouldEvaluate: true,
        reason: "Patrol availability changed.",
      };
    case "RISK_LEVEL_CHANGED":
      if (event.payload.previousRiskLevel === event.payload.newRiskLevel) {
        return {
          shouldEvaluate: false,
          reason: "Risk level did not change.",
        };
      }
      return {
        shouldEvaluate: true,
        reason: "Incident risk level changed.",
      };
    case "INCIDENT_REPORTED":
      return {
        shouldEvaluate: false,
        reason:
          "Unverified INCIDENT_REPORTED event logged; awaiting officer verification before AI Commander evaluation.",
      };
  }
}

async function buildInitialPrompt(
  event: CommanderEvent,
  operationalData: OperationalDataPort,
): Promise<string> {
  const incident = event.incidentId
    ? await operationalData.incidents.getIncidentById(event.incidentId)
    : null;

  const contextLines = [
    "TRIGGERING EVENT:",
    JSON.stringify(event, null, 2),
    "",
    incident
      ? `RELATED INCIDENT RECORD (verificationStatus: ${incident.verificationStatus}):\n${JSON.stringify(incident, null, 2)}`
      : event.incidentId
        ? `RELATED INCIDENT RECORD: Incident "${event.incidentId}" was not found in operational data.`
        : "RELATED INCIDENT RECORD: None specified on event.",
    "",
    "INSTRUCTIONS:",
    "- Use the controlled tools to inspect sightings, nearby villages, deterministic exposure (calculate_exposure), patrol teams, authorized team locations, routes, obstructions, and incident timeline as needed.",
    "- If proposing patrol assignments or community alerts, use recommend_patrol_assignment and generate_alert_draft (draft-only).",
    `- Produce a final CommanderRecommendation JSON with reviewStatus: "PENDING_REVIEW" and triggeredByEventId: "${event.eventId}".`,
  ];

  return contextLines.join("\n");
}

function extractRecommendationCandidate(
  structuredOutput: unknown,
  text: string | undefined,
): unknown {
  if (structuredOutput !== undefined) {
    return structuredOutput;
  }
  if (!text) {
    throw new Error("AI provider returned neither structuredOutput nor text.");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("AI provider returned non-JSON text for recommendation.");
  }
}

export function createCommanderOrchestrator(
  deps: CommanderDependencies,
): CommanderOrchestrator {
  const toolRegistry =
    deps.toolRegistry ?? createCommanderToolRegistry(deps.operationalData);
  const maxToolRounds = deps.maxToolRounds ?? DEFAULT_MAX_TOOL_ROUNDS;
  const responseSchema = z.toJSONSchema(
    PendingReviewRecommendationSchema,
  ) as JsonSchemaObject;

  return {
    async handleEvent(rawEvent: unknown): Promise<CommanderEvaluationResult> {
      const event = parseCommanderEvent(rawEvent);
      const decision = shouldTriggerCommanderEvaluation(event);

      if (!decision.shouldEvaluate) {
        return {
          status: "IGNORED",
          event,
          reason: decision.reason,
        };
      }

      const initialPrompt = await buildInitialPrompt(
        event,
        deps.operationalData,
      );
      const messages: ProviderMessage[] = [
        { role: "user", content: initialPrompt },
      ];
      const tools = toolRegistry.listProviderTools();

      let toolRoundsUsed = 0;

      while (true) {
        const response = await deps.provider.generate({
          systemInstruction: COMMANDER_SYSTEM_INSTRUCTION,
          messages,
          tools,
          responseSchema,
          temperature: 0.2,
        });

        if (response.finishReason === "ERROR" || response.finishReason === "SAFETY") {
          throw new Error(
            `AI provider terminated with finishReason=${response.finishReason}.`,
          );
        }

        if (response.toolCalls.length > 0) {
          if (toolRoundsUsed >= maxToolRounds) {
            throw new Error(
              `Commander exceeded maximum tool-call rounds (${maxToolRounds}).`,
            );
          }

          toolRoundsUsed += 1;
          messages.push({
            role: "assistant",
            content: response.text,
            toolCalls: response.toolCalls,
          });

          const toolResults: ProviderToolResult[] = [];
          for (const call of response.toolCalls) {
            const execResult = await toolRegistry.executeTool(
              call.name,
              call.arguments,
            );
            toolResults.push({
              callId: call.callId,
              name: call.name,
              output: execResult.ok ? execResult.output : execResult.error,
              isError: !execResult.ok,
            });
          }

          messages.push({
            role: "tool",
            toolResults,
          });
          continue;
        }

        const candidate = extractRecommendationCandidate(
          response.structuredOutput,
          response.text,
        );
        const validated = CommanderRecommendationSchema.parse(candidate);

        if (validated.reviewStatus !== "PENDING_REVIEW") {
          throw new Error(
            `Commander recommendations must start as PENDING_REVIEW, got "${validated.reviewStatus}".`,
          );
        }

        return {
          status: "EVALUATED",
          event,
          recommendation: validated,
          toolRoundsUsed,
        };
      }
    },
  };
}
