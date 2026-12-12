import assert from "node:assert/strict";
import {
  createMockRecommendationStoreAdapter,
  type AIProvider,
  type CommanderRecommendation,
  type ModifiedOfficerDecision,
  type PendingReviewRecommendation,
  type ProviderResponse,
} from "../lib/commander";
import {
  createCommanderRuntime,
  setCommanderRuntimeForTesting,
} from "../lib/commander/server";
import { POST as evaluatePost } from "../app/api/commander/evaluate/route";

function makeValidRecommendation(
  recommendationId: string,
  triggeredByEventId: string,
): PendingReviewRecommendation {
  return {
    recommendationId,
    incidentId: "inc-001",
    triggeredByEventId,
    situationSummary:
      "Officer-verified 7-elephant herd near Salbari agricultural boundary.",
    priority: "CRITICAL",
    affectedSettlements: [
      {
        villageId: "vil-001",
        name: "Salbari Hamlet (Fictional)",
        distanceKm: 1.59,
        exposureLevel: "CRITICAL",
      },
    ],
    recommendedActions: [
      {
        actionId: "act-001",
        actionType: "DISPATCH_PATROL",
        description: "Propose dispatching Gaja-Alpha-1 via northern corridor.",
        requiresOfficerApproval: true,
      },
    ],
    responseOptions: [
      {
        optionId: "opt-001",
        title: "Northern Corridor Interception",
        description: "Deploy Gaja-Alpha-1 and draft hamlet alert.",
        tradeoffs: ["14 min ETA"],
        patrolProposals: [
          {
            proposalId: "prop-001",
            teamId: "team-alpha",
            callSign: "Gaja-Alpha-1",
            recommendedRouteId: "route-north-corridor",
            estimatedEtaMinutes: 14,
            objective: "Guide herd away from paddy fields",
            rationale: "Nearest available team",
            requiresOfficerApproval: true,
          },
        ],
        alertDrafts: [
          {
            draftId: "alert-001",
            targetVillageIds: ["vil-001"],
            severity: "CRITICAL",
            headline: "Elephant herd near Salbari boundary",
            messageBody: "Stay indoors after dusk.",
            safetyInstructions: ["Avoid northern paths"],
            requiresOfficerApproval: true,
          },
        ],
        isRecommendedOption: true,
      },
    ],
    reasoning: "Verified sighting sight-101 with impassable bridge obs-001.",
    evidenceReferences: [
      {
        sourceType: "INCIDENT",
        referenceId: "inc-001",
        summary: "Critical verified incident.",
      },
    ],
    createdAt: "2026-12-12T07:15:00+05:30",
    reviewStatus: "PENDING_REVIEW",
  };
}

async function main() {
  // 1. Invalid POST event returns 400
  const invalidReq = new Request("http://localhost:3000/api/commander/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventType: "GPS_PING", lat: 21.8, lng: 86.3 }),
  });
  const invalidRes = await evaluatePost(invalidReq);
  assert.equal(invalidRes.status, 400);

  // 2. Unverified INCIDENT_REPORTED does not trigger Gemini (even without GEMINI_API_KEY)
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  setCommanderRuntimeForTesting(null);

  const unverifiedReq = new Request(
    "http://localhost:3000/api/commander/evaluate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: "evt-m4-unverified",
        eventType: "INCIDENT_REPORTED",
        timestamp: "2026-12-12T07:05:00+05:30",
        incidentId: "inc-002",
        payload: {
          reportedByRole: "CITIZEN",
          location: { lat: 21.805, lng: 86.295 },
          summary: "Citizen saw elephants near Jamuna fringe",
          isVerified: false,
        },
      }),
    },
  );
  const unverifiedRes = await evaluatePost(unverifiedReq);
  assert.equal(unverifiedRes.status, 200);
  const unverifiedJson = (await unverifiedRes.json()) as {
    status: string;
    triggered: boolean;
  };
  assert.equal(unverifiedJson.status, "IGNORED");
  assert.equal(unverifiedJson.triggered, false);

  // 3. Missing GEMINI_API_KEY on actionable event returns 503
  const actionableBody = JSON.stringify({
    eventId: "evt-m4-verified",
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
  const missingKeyRes = await evaluatePost(
    new Request("http://localhost:3000/api/commander/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: actionableBody,
    }),
  );
  assert.equal(missingKeyRes.status, 503);
  const missingKeyJson = (await missingKeyRes.json()) as {
    error: { code: string };
  };
  assert.equal(missingKeyJson.error.code, "GEMINI_NOT_CONFIGURED");

  if (prevKey !== undefined) {
    process.env.GEMINI_API_KEY = prevKey;
  }

  // 4. Valid event with mock provider generates & stores recommendation
  const mockProvider: AIProvider = {
    providerName: "mock-m4",
    async generate(): Promise<ProviderResponse> {
      return {
        structuredOutput: makeValidRecommendation(
          "rec-m4-001",
          "evt-m4-verified",
        ),
        toolCalls: [],
        finishReason: "STOP",
        modelId: "mock-model",
      };
    },
  };
  const testRuntime = createCommanderRuntime({
    providerOverride: mockProvider,
  });
  setCommanderRuntimeForTesting(testRuntime);

  const evalRes = await evaluatePost(
    new Request("http://localhost:3000/api/commander/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: actionableBody,
    }),
  );
  assert.equal(evalRes.status, 200);
  const evalJson = (await evalRes.json()) as {
    status: string;
    triggered: boolean;
    recommendation: CommanderRecommendation;
  };
  assert.equal(evalJson.status, "EVALUATED");
  assert.equal(evalJson.triggered, true);
  assert.equal(evalJson.recommendation.reviewStatus, "PENDING_REVIEW");

  // 5. Verify recommendation stored & retrievable by ID and incidentId
  const byId =
    await testRuntime.recommendationStore.getRecommendationById("rec-m4-001");
  assert.ok(byId);
  assert.equal(byId.recommendationId, "rec-m4-001");

  const byIncident =
    await testRuntime.recommendationStore.listRecommendationsByIncident(
      "inc-001",
    );
  assert.equal(byIncident.length, 1);

  // 6. Verify mock recommendation store MODIFIED decision ID checks
  const store = createMockRecommendationStoreAdapter();
  const orig = makeValidRecommendation("rec-orig", "evt-1");
  await store.saveRecommendation(orig);

  const revised: CommanderRecommendation = {
    ...makeValidRecommendation("rec-rev", "evt-1"),
    reviewStatus: "APPROVED",
    supersedesRecommendationId: "rec-orig",
    originatingOfficerDecisionId: "dec-1",
  };
  const modDecision: ModifiedOfficerDecision = {
    decisionId: "dec-1",
    recommendationId: "rec-orig",
    incidentId: "inc-001",
    officerId: "off-dfo-01",
    decision: "MODIFIED",
    revisedRecommendationId: "rec-rev",
    modifications: {
      modificationSummary: "Adjusted priority to HIGH",
      priorityOverride: "HIGH",
    },
    decidedAt: "2026-12-12T07:20:00+05:30",
  };
  await store.applyModifiedDecision({
    decision: modDecision,
    revisedRecommendation: revised,
  });

  const updatedOrig = await store.getRecommendationById("rec-orig");
  assert.equal(updatedOrig?.reviewStatus, "SUPERSEDED");
  if (updatedOrig?.reviewStatus === "SUPERSEDED") {
    assert.equal(updatedOrig.supersededByRecommendationId, "rec-rev");
  }

  await assert.rejects(
    () =>
      store.applyModifiedDecision({
        decision: { ...modDecision, revisedRecommendationId: "wrong-id" },
        revisedRecommendation: revised,
      }),
    /revisedRecommendationId must match/,
  );

  setCommanderRuntimeForTesting(null);
  console.log("Milestone 4 API & store verification: ALL CHECKS PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
