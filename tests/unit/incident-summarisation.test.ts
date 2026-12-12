import { describe, expect, it, vi } from "vitest";
import {
  createAIRuntime,
  INCIDENT_SUMMARY_PROMPT_VERSION,
  setAIRuntimeForTesting,
  type IncidentSummaryModelOutput,
} from "../../lib/ai";
import {
  GeminiClientService,
  type GenAIClientLike,
} from "../../lib/ai/services/gemini-client.service";
import type { AiCommanderSpatialContract } from "../../src/contracts/ai.contract";
import {
  GET as summaryGet,
  POST as summaryPost,
} from "../../app/api/v1/ai/incidents/[id]/summary/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("../../lib/prisma", () => ({
  prisma: {
    incident: {
      findUnique: vi.fn(async () => null),
    },
  },
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeSummaryKey123456";

function makeSummaryOutput(
  overrides: Partial<IncidentSummaryModelOutput> = {},
): IncidentSummaryModelOutput {
  return {
    incidentId: "inc-sum-1",
    shortSummary: "3 to 5 elephants reported near Salbari; Gaja-Alpha-1 assigned.",
    shortSummaryOdia: "ଶାଳବଣୀ ପାଖରେ ୩ରୁ ୫ଟି ହାତୀ ଦେଖାଯାଇଥିବା ରିପୋର୍ଟ ହୋଇଛି; ଗଜ-ଆଲଫା-୧ ନିୟୋଜିତ।",
    detailedSummary:
      "Verified incident with 2 correlated reports reporting between 3 and 5 elephants near Salbari Hamlet (1.6 km). Gaja-Alpha-1 is EN_ROUTE.",
    detailedSummaryOdia:
      "ଯାଞ୍ଚ ହୋଇଥିବା ଘଟଣାରେ ୨ଟି ରିପୋର୍ଟରେ ଶାଳବଣୀ ପାଖରେ ୩ରୁ ୫ଟି ହାତୀ ଥିବା ସୂଚନା ମିଳିଛି। ଗଜ-ଆଲଫା-୧ ପଠାଯାଇଛି।",
    confirmedFacts: [
      {
        statement: "Incident verified by Forest Officer DFO-01 at 06:40 IST.",
        source: "VERIFICATION",
        timestamp: "2026-12-12T06:40:00+05:30",
      },
    ],
    reportedClaims: [
      {
        statement: "Citizen text reported 3 elephants; Odia voice note reported 5 elephants.",
        source: "CITIZEN_REPORT",
        timestamp: "2026-12-12T06:20:00+05:30",
      },
    ],
    uncertainties: ["Exact herd size differs between citizen text (3) and voice (5)."],
    contradictions: ["Count mismatch: citizen text=3 vs voice recording=5."],
    missingInformation: ["Herd movement direction"],
    relatedReportCount: 2,
    elephantCountSummary: {
      minReported: 3,
      maxReported: 5,
      verifiedCount: 4,
      explanation: "Counts range 3–5 across correlated reports; not summed.",
    },
    nearbySettlementsSummary: "Salbari Hamlet (~1.6 km, pop. 850) within backend spatial buffer.",
    responderAssignmentSummary: "Gaja-Alpha-1 is EN_ROUTE.",
    chronologicalTimeline: [
      {
        timestamp: "2026-12-12T06:15:00+05:30",
        event: "Initial citizen sighting submitted",
        category: "REPORT",
        verified: false,
      },
      {
        timestamp: "2026-12-12T06:40:00+05:30",
        event: "Officer verified incident",
        category: "VERIFICATION",
        verified: true,
      },
    ],
    operationalStatus: "RESPONDING",
    recommendedOfficerAttention: ["Reconcile 3 vs 5 elephant count with patrol on arrival"],
    confidence: 0.88,
    advisoryOnly: true,
    ...overrides,
  };
}

function makeMockGemini(outputs: IncidentSummaryModelOutput[]): GeminiClientService {
  let idx = 0;
  return new GeminiClientService({
    envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
    clientFactory: () => ({
      models: {
        generateContent: vi.fn().mockImplementation(async () => {
          const item = outputs[Math.min(idx, outputs.length - 1)]!;
          idx += 1;
          return {
            text: JSON.stringify(item),
            modelVersion: "gemini-4-hydrogen",
            candidates: [
              { finishReason: "STOP", content: { parts: [{ text: "{}" }] } },
            ],
          } as unknown as Awaited<ReturnType<GenAIClientLike["models"]["generateContent"]>>;
        }),
        get: vi.fn(),
      },
    }),
  });
}

describe("AI Incident Summarisation Engine", () => {
  it("generates bilingual English/Odia summaries with geospatial settlements, assignments, timeline, promptVersion, and non-summed counts", async () => {
    const spatialContract: AiCommanderSpatialContract = {
      getAvailableResponders: vi.fn(async () => []),
      getNearbyTeams: vi.fn(async () => []),
      getNearbyVillages: vi.fn(async () => []),
      recommendPatrolCandidates: vi.fn(async () => []),
      getIncidentSpatialContext: vi.fn(async () => ({
        incident: {
          id: "inc-sum-1",
          divisionId: "div-similipal",
          title: "Salbari Herd",
          status: "responding",
          verificationStatus: "verified",
          severity: "high",
          location: { latitude: 21.842, longitude: 86.318 },
          reportedAt: "2026-12-12T06:15:00+05:30",
          updatedAt: "2026-12-12T06:40:00+05:30",
        },
        nearbyVillages: [
          {
            id: "vil-1",
            divisionId: "div-similipal",
            name: "Salbari Hamlet",
            location: { latitude: 21.852, longitude: 86.322 },
            population: 850,
            alertRadiusMeters: 5000,
          },
        ],
        nearbyResponders: [],
        activeObstructions: [],
      })),
    };

    const geminiClient = makeMockGemini([makeSummaryOutput()]);
    const runtime = createAIRuntime({
      geminiClient,
      spatialContract,
      disableRedis: true,
    });

    const res = await runtime.incidentSummarization.summarize({
      incidentId: "inc-sum-1",
      title: "Salbari Herd",
      status: "RESPONDING",
      riskLevel: "HIGH",
      verified: true,
      elephantCountVerified: 4,
      location: { lat: 21.842, lng: 86.318 },
      triggerReason: "INITIAL",
      reports: [
        {
          reportId: "rep-1",
          description: "Saw 3 elephants near paddy",
          status: "VERIFIED",
          observedAt: "2026-12-12T06:15:00+05:30",
          elephantCount: 3,
        },
        {
          reportId: "rep-2",
          description: "Voice report mentioning 5 elephants",
          status: "VERIFIED",
          observedAt: "2026-12-12T06:20:00+05:30",
          elephantCount: 5,
        },
      ],
      unifiedExtractions: [],
      imageAnalyses: [],
      voiceTranscripts: [],
      nearbySettlements: [],
      assignments: [
        {
          assignmentId: "asg-1",
          responderName: "Gaja-Alpha-1",
          status: "EN_ROUTE",
        },
      ],
      historicalEvents: [],
      timelineNotes: [],
    });

    expect(res.success).toBe(true);
    expect(res.data?.shortSummary).toContain("3 to 5 elephants");
    expect(res.data?.shortSummaryOdia).toContain("ଶାଳବଣୀ");
    expect(res.data?.relatedReportCount).toBe(2);
    // Counts are bounded [3..5], NEVER summed to 8
    expect(res.data?.elephantCountSummary.minReported).toBe(3);
    expect(res.data?.elephantCountSummary.maxReported).toBe(5);
    expect(res.data?.elephantCountSummary.verifiedCount).toBe(4);
    expect(res.data?.contradictions).toHaveLength(1);
    expect(res.data?.chronologicalTimeline).toHaveLength(2);
    expect(res.data?.modelName).toBe("gemini-4-hydrogen");
    expect(res.data?.promptVersion).toBe(INCIDENT_SUMMARY_PROMPT_VERSION);
    expect(res.data?.version).toBe(1);
    expect(spatialContract.getIncidentSpatialContext).toHaveBeenCalledWith("inc-sum-1");
  });

  it("strips unverified claims from confirmedFacts when incident is unverified, and handles missing data cleanly", async () => {
    // Gemini erroneously puts a sighting claim into confirmedFacts despite verified=false
    const leakyModelOutput = makeSummaryOutput({
      incidentId: "inc-unv-1",
      confirmedFacts: [
        {
          statement: "There are definitely 4 elephants in Salbari.",
          source: "CITIZEN_REPORT",
          timestamp: "2026-12-12T06:15:00+05:30",
        },
      ],
      reportedClaims: [],
      missingInformation: [
        "No image or voice evidence",
        "No responder assigned",
        "No backend geospatial settlements provided",
      ],
      uncertainties: ["Unverified single citizen report"],
      contradictions: [],
      relatedReportCount: 99, // wrong LLM count should be overridden by exact backend count (1)
    });

    const runtime = createAIRuntime({
      geminiClient: makeMockGemini([leakyModelOutput]),
      disableRedis: true,
    });

    const res = await runtime.incidentSummarization.summarize({
      incidentId: "inc-unv-1",
      title: "Unverified Sighting",
      status: "OPEN",
      riskLevel: "UNKNOWN",
      verified: false,
      location: { lat: 21.842, lng: 86.318 },
      triggerReason: "INITIAL",
      reports: [
        {
          reportId: "rep-u1",
          description: "Possible elephant sound near forest",
          status: "SUBMITTED",
          observedAt: "2026-12-12T06:15:00+05:30",
          elephantCount: null,
        },
      ],
      unifiedExtractions: [],
      imageAnalyses: [],
      voiceTranscripts: [],
      nearbySettlements: [],
      assignments: [],
      historicalEvents: [],
      timelineNotes: [],
    });

    expect(res.success).toBe(true);
    expect(res.data?.confirmedFacts).toHaveLength(0);
    expect(res.data?.reportedClaims.length).toBeGreaterThanOrEqual(1);
    expect(res.data?.relatedReportCount).toBe(1);
    expect(res.data?.elephantCountSummary.minReported).toBeNull();
    expect(res.data?.elephantCountSummary.verifiedCount).toBeNull();
    expect(res.data?.missingInformation.length).toBeGreaterThan(0);
  });

  it("supports async summary regeneration and version history via /api/v1/ai/incidents/[id]/summary", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "off-sum-1",
      name: "Officer",
      email: "officer@example.com",
      role: "OFFICER",
      isActive: true,
    });

    const runtime = createAIRuntime({
      geminiClient: makeMockGemini([
        makeSummaryOutput({ incidentId: "inc-regen-1" }),
        makeSummaryOutput({
          incidentId: "inc-regen-1",
          shortSummary: "Updated summary after assignment arrival.",
        }),
      ]),
      disableRedis: true,
    });
    setAIRuntimeForTesting(runtime);

    const basePayload = {
      title: "Salbari Herd",
      status: "OPEN",
      riskLevel: "HIGH",
      verified: false,
      location: { lat: 21.842, lng: 86.318 },
      reports: [
        {
          reportId: "rep-1",
          description: "3 elephants near road",
          status: "SUBMITTED",
          observedAt: "2026-12-12T06:15:00+05:30",
          elephantCount: 3,
        },
      ],
    };

    // v1 sync
    const post1 = await summaryPost(
      new Request("http://localhost:3000/api/v1/ai/incidents/inc-regen-1/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...basePayload, triggerReason: "INITIAL" }),
      }),
      { params: Promise.resolve({ id: "inc-regen-1" }) },
    );
    expect(post1.status).toBe(200);

    // v2 async regeneration
    const post2 = await summaryPost(
      new Request("http://localhost:3000/api/v1/ai/incidents/inc-regen-1/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...basePayload,
          mode: "async",
          triggerReason: "ASSIGNMENT_UPDATED",
        }),
      }),
      { params: Promise.resolve({ id: "inc-regen-1" }) },
    );
    expect(post2.status).toBe(202);

    await runtime.worker.drainQueue();

    const getRes = await summaryGet(
      new Request("http://localhost:3000/api/v1/ai/incidents/inc-regen-1/summary"),
      { params: Promise.resolve({ id: "inc-regen-1" }) },
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      data: {
        versionCount: number;
        latest: { version: number; shortSummary: string; triggerReason: string };
      };
    };
    expect(getJson.data.versionCount).toBe(2);
    expect(getJson.data.latest.version).toBe(2);
    expect(getJson.data.latest.triggerReason).toBe("ASSIGNMENT_UPDATED");
    expect(getJson.data.latest.shortSummary).toContain("Updated summary");

    setAIRuntimeForTesting(null);
  });
});
