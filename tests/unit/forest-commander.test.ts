import { describe, expect, it, vi } from "vitest";
import {
  createAIRuntime,
  FOREST_COMMANDER_PROMPT_VERSION,
  setAIRuntimeForTesting,
  SocketBroadcasterAnalysisNotifier,
  type ForestCommanderModelOutput,
} from "../../lib/ai";
import {
  GeminiClientService,
  type GenAIClientLike,
} from "../../lib/ai/services/gemini-client.service";
import type { AiCommanderSpatialContract } from "../../src/contracts/ai.contract";
import type { RealtimeEventBroadcaster } from "../../src/socket/event-broadcaster";
import {
  GET as commanderGet,
  POST as commanderPost,
} from "../../app/api/v1/ai/commander/route";
import { GET as commanderPlanGet } from "../../app/api/v1/ai/commander/[planId]/route";
import { POST as commanderDecisionPost } from "../../app/api/v1/ai/commander/[planId]/decision/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeCommanderFlagship123";

function makeValidCommanderOutput(
  overrides: Partial<ForestCommanderModelOutput> = {},
): ForestCommanderModelOutput {
  return {
    situationSummary:
      "Verified 7-elephant herd near Salbari agricultural boundary; timber bridge impassable.",
    priority: "critical",
    confirmedFacts: [
      "Incident inc-001 verified by DFO-01.",
      "Timber bridge obstruction obs-001 marked IMPASSABLE.",
    ],
    uncertainties: ["Herd direction beyond northern paddy edge unconfirmed."],
    affectedSettlements: [
      {
        villageId: "vil-001",
        name: "Salbari Hamlet (Fictional)",
        distanceMeters: 1590,
        exposureLevel: "critical",
        exposureNotes: "Within 2km of verified sighting.",
      },
    ],
    recommendedTeams: [
      {
        teamId: "team-alpha",
        teamName: "Gaja-Alpha-1",
        reason: "Highest suitability score (92) with NIGHT_THERMAL capability and clear northern corridor.",
        routeSummary: "Northern Range Perimeter Road (~14 min ETA).",
        estimatedEtaMinutes: 14,
        isStraightLineApprox: false,
        suitabilityScore: 92,
        supportingData: ["get_available_teams", "calculate_exposure", "get_route_obstructions"],
      },
    ],
    alternativeTeams: [
      {
        teamId: "team-bravo",
        teamName: "Gaja-Bravo-2",
        reason: "Secondary backup unit if northern road experiences congestion.",
        estimatedEtaMinutes: 22,
        suitabilityScore: 76,
      },
    ],
    alternativeActions: [
      "Stage Gaja-Bravo-2 at eastern junction as fallback containment.",
    ],
    resourceConstraints: ["Timber bridge route blocked by fallen sal tree."],
    outstandingDecisions: [
      "Officer approval required to dispatch Gaja-Alpha-1 and publish Salbari alert.",
    ],
    unresolvedConcerns: ["Night visibility deteriorating after 19:30 IST."],
    suggestedOfficerActions: [
      "Approve Gaja-Alpha-1 deployment via northern corridor.",
      "Review and publish Odia precautionary alert for Salbari Hamlet.",
    ],
    communityAlertDraft: {
      language: "or",
      headline: "ଶାଳବଣୀ ପାଖରେ ହାତୀ ସତର୍କତା",
      message:
        "ଶାଳବଣୀ ଅଞ୍ଚଳର ବାସିନ୍ଦାମାନେ ସନ୍ଧ୍ୟା ପରେ ଘର ଭିତରେ ରୁହନ୍ତୁ ଏବଂ ଉତ୍ତର ପଥ ପରିହାର କରନ୍ତୁ।",
      englishMessage:
        "Residents of Salbari stay indoors after dusk and avoid northern agricultural paths.",
      safetyInstructions: [
        "Stay indoors after dusk.",
        "Keep safe distance and contact forest helpline immediately.",
      ],
      targetVillageIds: ["vil-001"],
      requiresOfficerApproval: true,
    },
    requiresOfficerApproval: true,
    ...overrides,
  };
}

function makeToolCallingGemini(
  finalOutputs: ForestCommanderModelOutput[],
): GeminiClientService {
  let outIdx = 0;
  let callTurn = 0;

  const generateContent = vi.fn().mockImplementation(async () => {
    callTurn += 1;
    // First turn in each evaluation requests backend tools
    if (callTurn % 2 === 1) {
      return {
        modelVersion: "gemini-4-hydrogen",
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  functionCall: {
                    id: `fc-${callTurn}-1`,
                    name: "get_incident_details",
                    args: { incidentId: "inc-001" },
                  },
                },
                {
                  functionCall: {
                    id: `fc-${callTurn}-2`,
                    name: "calculate_exposure",
                    args: { incidentId: "inc-001", radiusKm: 10 },
                  },
                },
              ],
            },
          },
        ],
      } as unknown as Awaited<ReturnType<GenAIClientLike["models"]["generateContent"]>>;
    }

    const payload = finalOutputs[Math.min(outIdx, finalOutputs.length - 1)]!;
    outIdx += 1;
    return {
      text: JSON.stringify(payload),
      modelVersion: "gemini-4-hydrogen",
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }],
    } as unknown as Awaited<ReturnType<GenAIClientLike["models"]["generateContent"]>>;
  });

  return new GeminiClientService({
    envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
    clientFactory: () => ({
      models: { generateContent, get: vi.fn() },
    }),
  });
}

describe("AI Forest Intelligence Commander (Flagship)", () => {
  it("runs tool-calling evaluation, grounds deterministic patrol scores, broadcasts Socket.IO events, and supports officer approve/reject/modify", async () => {
    const broadcastAiPlan = vi.fn(async () => {});
    const notifier = new SocketBroadcasterAnalysisNotifier({
      broadcastAiPlan,
    } as unknown as RealtimeEventBroadcaster);

    const spatialContract: AiCommanderSpatialContract = {
      getAvailableResponders: vi.fn(async () => []),
      getNearbyTeams: vi.fn(async () => []),
      getNearbyVillages: vi.fn(async () => []),
      getIncidentSpatialContext: vi.fn(async () => null),
      recommendPatrolCandidates: vi.fn(async () => [
        {
          responderId: "team-alpha",
          teamName: "Gaja-Alpha-1",
          divisionId: "div-similipal",
          status: "available" as const,
          eligible: true,
          suitabilityScore: 92,
          distanceMeters: 4200,
          estimatedTravelMinutes: 14,
          isStraightLineApprox: false,
          distanceLabel: "4.2 km (road)",
          routeFeasible: true,
          obstructedByIds: [],
          activeAssignmentCount: 0,
          maxWorkload: 2,
          reasons: ["Nearest available team", "NIGHT_THERMAL equipped"],
        },
        {
          responderId: "team-bravo",
          teamName: "Gaja-Bravo-2",
          divisionId: "div-similipal",
          status: "available" as const,
          eligible: true,
          suitabilityScore: 76,
          distanceMeters: 7800,
          estimatedTravelMinutes: 22,
          isStraightLineApprox: false,
          distanceLabel: "7.8 km (road)",
          routeFeasible: true,
          obstructedByIds: [],
          activeAssignmentCount: 0,
          maxWorkload: 2,
          reasons: ["Secondary reserve unit"],
        },
      ]),
    };

    const geminiClient = makeToolCallingGemini([
      makeValidCommanderOutput(),
      makeValidCommanderOutput({
        situationSummary: "Regenerated plan after patrol status update.",
      }),
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      spatialContract,
      evidenceNotifier: notifier,
      disableRedis: true,
    });

    // 1. Initial evaluation -> planVersion 1, ai:plan:generated
    const res1 = await runtime.forestCommander.evaluateSituation(
      {
        incidentId: "inc-001",
        divisionId: "div-similipal",
        eventId: "evt-1",
        triggerReason: "SIGHTING_VERIFIED",
      },
      {
        userId: "off-1",
        role: "OFFICER",
        divisionId: "div-similipal",
      },
    );

    expect(res1.success).toBe(true);
    expect(res1.status).toBe("REQUIRES_REVIEW");
    expect(res1.data?.planVersion).toBe(1);
    expect(res1.data?.approvalStatus).toBe("PENDING_REVIEW");
    expect(res1.data?.requiresOfficerApproval).toBe(true);
    expect(res1.data?.promptVersion).toBe(FOREST_COMMANDER_PROMPT_VERSION);
    expect(res1.data?.toolCallsUsed).toBe(2);
    expect(res1.data?.recommendedTeams[0]?.suitabilityScore).toBe(92);
    expect(broadcastAiPlan).toHaveBeenNthCalledWith(
      1,
      "ai:plan:generated",
      expect.objectContaining({
        planId: res1.data!.planId,
        incidentId: "inc-001",
        requiresOfficerApproval: true,
      }),
    );

    // 2. Regenerate -> planVersion 2 supersedes v1, ai:plan:revised
    const res2 = await runtime.forestCommander.evaluateSituation(
      {
        incidentId: "inc-001",
        divisionId: "div-similipal",
        triggerReason: "REGENERATION",
      },
      {
        userId: "off-1",
        role: "OFFICER",
        divisionId: "div-similipal",
      },
    );
    expect(res2.data?.planVersion).toBe(2);
    const v1Updated = await runtime.forestCommander.store.getPlanById(
      res1.data!.planId,
    );
    expect(v1Updated?.approvalStatus).toBe("SUPERSEDED");
    expect(broadcastAiPlan).toHaveBeenNthCalledWith(
      2,
      "ai:plan:revised",
      expect.objectContaining({ planId: res2.data!.planId }),
    );

    // 3. Officer modifies v2 (selects team-bravo & edits Odia alert)
    const modRes = await runtime.forestCommander.recordOfficerDecision({
      planId: res2.data!.planId,
      officerId: "off-dfo-1",
      rawDecision: {
        decision: "MODIFIED",
        selectedTeamIds: ["team-bravo"],
        editedAlertDraft: {
          language: "or",
          message: "ଶାଳବଣୀ ଅଞ୍ଚଳରେ ସତର୍କ ରୁହନ୍ତୁ, ବାହାରକୁ ଯାଆନ୍ତୁ ନାହିଁ।",
          safetyInstructions: ["Remain indoors"],
          targetVillageIds: ["vil-001"],
          requiresOfficerApproval: true,
        },
        notes: "Assigning Bravo-2 while Alpha-1 refuels.",
      },
    });
    expect(modRes.success).toBe(true);
    expect(modRes.data?.decision.decision).toBe("MODIFIED");
    expect(modRes.data?.revisedPlan?.planVersion).toBe(3);
    expect(modRes.data?.revisedPlan?.recommendedTeams[0]?.teamId).toBe(
      "team-bravo",
    );
    expect(modRes.data?.revisedPlan?.approvalStatus).toBe("APPROVED");

    // Officer decisions stored separately from AI recommendation records
    const decisions = await runtime.forestCommander.store.listDecisionsByIncident(
      "inc-001",
    );
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.officerId).toBe("off-dfo-1");

    // Audit records captured
    const audits = await runtime.forestCommander.store.listCommanderAudits(
      "inc-001",
    );
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });

  it("blocks unsafe citizen alert drafts and rejects fabricated team IDs", async () => {
    const runtimeUnsafe = createAIRuntime({
      geminiClient: makeToolCallingGemini([
        makeValidCommanderOutput({
          communityAlertDraft: {
            language: "en",
            message: "Villagers should approach the elephants with torches to chase them.",
            safetyInstructions: ["Approach elephants carefully"],
            targetVillageIds: ["vil-001"],
            requiresOfficerApproval: true,
          },
        }),
      ]),
      disableRedis: true,
    });

    const unsafeRes = await runtimeUnsafe.forestCommander.evaluateSituation(
      { incidentId: "inc-001", divisionId: "div-similipal", triggerReason: "MANUAL_EVALUATION" },
      { userId: "off-1", role: "OFFICER", divisionId: "div-similipal" },
    );
    expect(unsafeRes.success).toBe(false);
    expect(unsafeRes.error?.code).toBe("SAFETY_BLOCKED");

    const runtimeHallucinatedTeam = createAIRuntime({
      geminiClient: makeToolCallingGemini([
        makeValidCommanderOutput({
          recommendedTeams: [
            {
              teamId: "team-invented-999",
              reason: "Invented team",
              supportingData: ["none"],
            },
          ],
        }),
      ]),
      disableRedis: true,
    });

    const badTeamRes = await runtimeHallucinatedTeam.forestCommander.evaluateSituation(
      { incidentId: "inc-001", divisionId: "div-similipal", triggerReason: "MANUAL_EVALUATION" },
      { userId: "off-1", role: "OFFICER", divisionId: "div-similipal" },
    );
    expect(badTeamRes.success).toBe(false);
    expect(badTeamRes.error?.code).toBe("MALFORMED_RESPONSE");
  });

  it("exposes authorized Commander REST endpoints for situation, plan details, history, and approve/reject", async () => {
    const runtime = createAIRuntime({
      geminiClient: makeToolCallingGemini([makeValidCommanderOutput()]),
      disableRedis: true,
    });
    setAIRuntimeForTesting(runtime);

    // Citizen blocked (403)
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: "cit-1",
      name: "Citizen",
      email: "c@example.com",
      role: "CITIZEN",
      isActive: true,
    });
    const forbidden = await commanderGet(
      new Request("http://localhost:3000/api/v1/ai/commander?divisionId=div-similipal"),
    );
    expect(forbidden.status).toBe(403);

    // Officer authorized
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "off-api-1",
      name: "Officer",
      email: "o@example.com",
      role: "OFFICER",
      isActive: true,
    });

    const postRes = await commanderPost(
      new Request("http://localhost:3000/api/v1/ai/commander", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentId: "inc-001",
          divisionId: "div-similipal",
          triggerReason: "SIGHTING_VERIFIED",
        }),
      }),
    );
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as { data: { planId: string } };

    const detailRes = await commanderPlanGet(
      new Request(`http://localhost:3000/api/v1/ai/commander/${postJson.data.planId}`),
      { params: Promise.resolve({ planId: postJson.data.planId }) },
    );
    expect(detailRes.status).toBe(200);

    const approveRes = await commanderDecisionPost(
      new Request(
        `http://localhost:3000/api/v1/ai/commander/${postJson.data.planId}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision: "APPROVED",
            notes: "Approved by DFO",
          }),
        },
      ),
      { params: Promise.resolve({ planId: postJson.data.planId }) },
    );
    expect(approveRes.status).toBe(200);
    const approveJson = (await approveRes.json()) as {
      data: { plan: { approvalStatus: string } };
    };
    expect(approveJson.data.plan.approvalStatus).toBe("APPROVED");

    const sitRes = await commanderGet(
      new Request(
        "http://localhost:3000/api/v1/ai/commander?divisionId=div-similipal&incidentId=inc-001",
      ),
    );
    expect(sitRes.status).toBe(200);

    setAIRuntimeForTesting(null);
  });
});

