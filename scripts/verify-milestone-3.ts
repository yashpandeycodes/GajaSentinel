import assert from "node:assert/strict";
import {
  createCommanderOrchestrator,
  createMockOperationalDataAdapter,
  type AIProvider,
  type ProviderGenerateRequest,
  type ProviderResponse,
} from "../lib/commander";
import { createGeminiProvider } from "../lib/commander/server";

function makeValidRecommendationJson(triggeredByEventId: string) {
  return {
    recommendationId: "rec-test-001",
    incidentId: "inc-001",
    triggeredByEventId,
    situationSummary:
      "Officer-verified 7-elephant herd near Salbari agricultural boundary; northern corridor clear while timber bridge is impassable.",
    priority: "CRITICAL",
    affectedSettlements: [
      {
        villageId: "vil-001",
        name: "Salbari Hamlet (Fictional)",
        distanceKm: 1.59,
        exposureLevel: "CRITICAL",
        exposureNotes: "Within 2km of verified herd sighting.",
      },
    ],
    recommendedActions: [
      {
        actionId: "act-001",
        actionType: "DISPATCH_PATROL",
        description:
          "Propose dispatching Gaja-Alpha-1 via Northern Range Perimeter Road.",
        requiresOfficerApproval: true,
      },
    ],
    responseOptions: [
      {
        optionId: "opt-001",
        title: "Perimeter Interception via Northern Corridor",
        description:
          "Route Gaja-Alpha-1 via clear Northern Range Perimeter Road while issuing a precautionary hamlet alert.",
        tradeoffs: ["14 min ETA vs 9 min blocked bridge shortcut"],
        patrolProposals: [
          {
            proposalId: "prop-001",
            teamId: "team-alpha",
            callSign: "Gaja-Alpha-1",
            recommendedRouteId: "route-north-corridor",
            estimatedEtaMinutes: 14,
            objective: "Guide herd away from Salbari paddy fields",
            rationale: "Nearest available team with NIGHT_THERMAL capability",
            requiresOfficerApproval: true,
          },
        ],
        alertDrafts: [
          {
            draftId: "alert-001",
            targetVillageIds: ["vil-001"],
            severity: "CRITICAL",
            headline: "Elephant herd near Salbari boundary",
            messageBody: "Remain indoors after dusk and avoid northern paths.",
            safetyInstructions: ["Do not approach or use firecrackers"],
            requiresOfficerApproval: true,
          },
        ],
        isRecommendedOption: true,
      },
    ],
    reasoning:
      "Based on verified sighting sight-101, deterministic exposure CRITICAL for Salbari Hamlet, and impassable bridge obstruction obs-001.",
    evidenceReferences: [
      {
        sourceType: "INCIDENT",
        referenceId: "inc-001",
        summary: "Officer-verified critical incident near Salbari.",
      },
    ],
    createdAt: "2026-12-12T07:10:00+05:30",
    reviewStatus: "PENDING_REVIEW",
  };
}

async function main() {
  const operationalData = createMockOperationalDataAdapter();

  // 1. Event filtering without calling AI provider
  let providerCalls = 0;
  const countingProvider: AIProvider = {
    providerName: "mock-counting",
    async generate(): Promise<ProviderResponse> {
      providerCalls += 1;
      return {
        toolCalls: [],
        finishReason: "STOP",
        modelId: "mock-model",
      };
    },
  };

  const filteringOrchestrator = createCommanderOrchestrator({
    provider: countingProvider,
    operationalData,
  });

  const unverifiedRes = await filteringOrchestrator.handleEvent({
    eventId: "evt-unverified",
    eventType: "INCIDENT_REPORTED",
    timestamp: "2026-12-12T07:05:00+05:30",
    incidentId: "inc-002",
    payload: {
      reportedByRole: "CITIZEN",
      location: { lat: 21.805, lng: 86.295 },
      summary: "Citizen saw elephants near Jamuna fringe",
      isVerified: false,
    },
  });
  assert.equal(unverifiedRes.status, "IGNORED");
  assert.equal(providerCalls, 0, "INCIDENT_REPORTED must not invoke provider");

  const noopPatrolRes = await filteringOrchestrator.handleEvent({
    eventId: "evt-noop-patrol",
    eventType: "PATROL_STATUS_CHANGED",
    timestamp: "2026-12-12T07:06:00+05:30",
    payload: {
      teamId: "team-alpha",
      previousStatus: "AVAILABLE",
      newStatus: "AVAILABLE",
    },
  });
  assert.equal(noopPatrolRes.status, "IGNORED");
  assert.equal(providerCalls, 0, "No-op patrol status must not invoke provider");

  // 2. Full tool-calling loop through controlled registry + officer safeguards
  let step = 0;
  const toolLoopProvider: AIProvider = {
    providerName: "mock-tool-loop",
    async generate(request: ProviderGenerateRequest): Promise<ProviderResponse> {
      step += 1;
      if (step === 1) {
        assert.ok(request.tools && request.tools.length === 11);
        return {
          toolCalls: [
            {
              callId: "call-1",
              name: "calculate_exposure",
              arguments: { incidentId: "inc-001", radiusKm: 10 },
            },
          ],
          finishReason: "TOOL_CALLS",
          modelId: "mock-model",
        };
      }
      if (step === 2) {
        const lastMsg = request.messages[request.messages.length - 1];
        assert.equal(lastMsg.role, "tool");
        return {
          toolCalls: [
            {
              callId: "call-2",
              name: "recommend_patrol_assignment",
              arguments: {
                teamId: "team-alpha",
                objective: "Guide herd away from Salbari paddy fields",
                rationale: "Nearest available team",
              },
            },
          ],
          finishReason: "TOOL_CALLS",
          modelId: "mock-model",
        };
      }
      return {
        structuredOutput: makeValidRecommendationJson("evt-verified-001"),
        toolCalls: [],
        finishReason: "STOP",
        modelId: "mock-model",
      };
    },
  };

  const orchestrator = createCommanderOrchestrator({
    provider: toolLoopProvider,
    operationalData,
  });

  const evalRes = await orchestrator.handleEvent({
    eventId: "evt-verified-001",
    eventType: "SIGHTING_VERIFIED",
    timestamp: "2026-12-12T06:32:00+05:30",
    incidentId: "inc-001",
    payload: {
      sightingId: "sight-101",
      verifiedByOfficerId: "off-dfo-01",
      location: { lat: 21.842, lng: 86.318 },
      herdSizeEstimate: 7,
    },
  });
  assert.equal(evalRes.status, "EVALUATED");
  if (evalRes.status === "EVALUATED") {
    assert.equal(evalRes.toolRoundsUsed, 2);
    assert.equal(evalRes.recommendation.reviewStatus, "PENDING_REVIEW");
    assert.equal(
      evalRes.recommendation.responseOptions[0].patrolProposals[0]
        .requiresOfficerApproval,
      true,
    );
    assert.equal(
      evalRes.recommendation.responseOptions[0].alertDrafts[0]
        .requiresOfficerApproval,
      true,
    );
  }

  // 3. Maximum tool-call round limit enforcement (max 5)
  const infiniteToolProvider: AIProvider = {
    providerName: "mock-infinite-tools",
    async generate(): Promise<ProviderResponse> {
      return {
        toolCalls: [
          {
            callId: "loop-call",
            name: "get_active_incidents",
            arguments: {},
          },
        ],
        finishReason: "TOOL_CALLS",
        modelId: "mock-model",
      };
    },
  };

  const cappedOrchestrator = createCommanderOrchestrator({
    provider: infiniteToolProvider,
    operationalData,
    maxToolRounds: 5,
  });

  await assert.rejects(
    () =>
      cappedOrchestrator.handleEvent({
        eventId: "evt-loop",
        eventType: "ROUTE_OBSTRUCTED",
        timestamp: "2026-12-12T06:38:00+05:30",
        incidentId: "inc-001",
        payload: {
          routeId: "route-river-bridge",
          obstructionId: "obs-001",
          severity: "IMPASSABLE",
          reason: "Fallen tree",
        },
      }),
    /maximum tool-call rounds \(5\)/i,
  );

  // 4. Invalid model output rejection (auto-approved recommendation rejected)
  const autoApproveProvider: AIProvider = {
    providerName: "mock-auto-approve",
    async generate(): Promise<ProviderResponse> {
      const rec = makeValidRecommendationJson("evt-bad-output");
      return {
        structuredOutput: { ...rec, reviewStatus: "APPROVED" },
        toolCalls: [],
        finishReason: "STOP",
        modelId: "mock-model",
      };
    },
  };

  const strictOrchestrator = createCommanderOrchestrator({
    provider: autoApproveProvider,
    operationalData,
  });

  await assert.rejects(
    () =>
      strictOrchestrator.handleEvent({
        eventId: "evt-bad-output",
        eventType: "SIGHTING_VERIFIED",
        timestamp: "2026-12-12T06:32:00+05:30",
        incidentId: "inc-001",
        payload: {
          sightingId: "sight-101",
          verifiedByOfficerId: "off-dfo-01",
          location: { lat: 21.842, lng: 86.318 },
        },
      }),
    /PENDING_REVIEW/,
  );

  // 5. Missing GEMINI_API_KEY and API error handling
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  assert.throws(() => createGeminiProvider(), /GEMINI_API_KEY is required/i);
  if (prevKey !== undefined) {
    process.env.GEMINI_API_KEY = prevKey;
  }

  const errorProvider: AIProvider = {
    providerName: "mock-error",
    async generate(): Promise<ProviderResponse> {
      return {
        toolCalls: [],
        finishReason: "ERROR",
        modelId: "mock-model",
      };
    },
  };

  const errorOrchestrator = createCommanderOrchestrator({
    provider: errorProvider,
    operationalData,
  });

  await assert.rejects(
    () =>
      errorOrchestrator.handleEvent({
        eventId: "evt-api-err",
        eventType: "SIGHTING_VERIFIED",
        timestamp: "2026-12-12T06:32:00+05:30",
        incidentId: "inc-001",
        payload: {
          sightingId: "sight-101",
          verifiedByOfficerId: "off-dfo-01",
          location: { lat: 21.842, lng: 86.318 },
        },
      }),
    /finishReason=ERROR/,
  );

  console.log("Milestone 3 verification: ALL 6 CHECKS PASSED (mock mode; live Gemini skipped — no GEMINI_API_KEY in .env.local)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
