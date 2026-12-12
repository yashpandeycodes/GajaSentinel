import { describe, expect, it, vi } from "vitest";
import {
  createAIRuntime,
  setAIRuntimeForTesting,
  SocketBroadcasterAnalysisNotifier,
  type CorrelationModelOutput,
} from "../../lib/ai";
import {
  GeminiClientService,
  type GenAIClientLike,
} from "../../lib/ai/services/gemini-client.service";
import type { GeospatialRepositoryPort } from "../../src/contracts/persistence.contract";
import type { RealtimeEventBroadcaster } from "../../src/socket/event-broadcaster";
import {
  GET as correlationsGet,
  PATCH as correlationsPatch,
  POST as correlationsPost,
} from "../../app/api/v1/ai/correlations/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeCorrelationKey123456";

function makeMockGemini(outputs: CorrelationModelOutput[]): GeminiClientService {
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

describe("AI-Assisted Spatial & Temporal Incident Correlation Engine", () => {
  it("retrieves PostGIS candidates for repeated observations, emits Socket.IO correlation event, and never auto-merges", async () => {
    const findIncidentsInRadius = vi.fn(async () => [
      {
        id: "inc-pg-101",
        divisionId: "div-similipal",
        title: "Salbari Herd",
        description: "4 elephants moving east near Salbari canal",
        status: "verified" as const,
        verificationStatus: "verified" as const,
        severity: "high" as const,
        elephantCount: 4,
        location: { latitude: 21.842, longitude: 86.318 },
        reportedAt: "2026-12-12T06:20:00+05:30",
        updatedAt: "2026-12-12T06:25:00+05:30",
      },
    ]);

    const geospatialRepo = {
      findIncidentsInRadius,
    } as unknown as GeospatialRepositoryPort;

    const broadcastIncidentClusterUpdated = vi.fn(async () => {});
    const broadcastNotification = vi.fn(async () => {});
    const notifier = new SocketBroadcasterAnalysisNotifier({
      broadcastIncidentClusterUpdated,
      broadcastNotification,
    } as unknown as RealtimeEventBroadcaster);

    const geminiClient = makeMockGemini([
      {
        candidateIncidentId: "inc-pg-101",
        relatedReportIds: ["inc-anchor-inc-pg-101"],
        correlationStatus: "strong_candidate_match",
        supportingSignals: [
          "Within 420m and 15 min of verified incident inc-pg-101",
          "Consistent elephant count (4) and eastward direction",
          "Independent citizen observation",
        ],
        contradictorySignals: [],
        uncertainties: [],
        explanation:
          "Strong spatial-temporal and behavioral match with active incident inc-pg-101; officer review required before linking.",
        requiresOfficerReview: true,
      },
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      geospatialRepo,
      evidenceNotifier: notifier,
      disableRedis: true,
    });

    const res = await runtime.incidentCorrelation.correlateSpatialTemporal({
      targetReport: {
        reportId: "rep-repeat-2",
        divisionId: "div-similipal",
        reporterUserId: "cit-2",
        description: "4 elephants heading east near Salbari paddy canal",
        category: "elephant_sighting",
        status: "SUBMITTED",
        latitude: 21.845,
        longitude: 86.32,
        gpsAccuracyMeters: 15,
        observedAt: "2026-12-12T06:35:00+05:30",
        elephantCount: 4,
        movementDirection: "East",
      },
      candidateReports: [],
      radiusMeters: 3000,
      timeWindowMinutes: 120,
      maxGpsUncertaintyBonusMeters: 500,
      persistDecision: true,
    });

    expect(findIncidentsInRadius).toHaveBeenCalledTimes(1);
    expect(res.success).toBe(true);
    expect(res.status).toBe("REQUIRES_REVIEW");
    expect(res.data?.correlationStatus).toBe("strong_candidate_match");
    expect(res.data?.candidateIncidentId).toBe("inc-pg-101");
    expect(res.data?.autoMerged).toBe(false);
    expect(res.data?.requiresOfficerReview).toBe(true);
    expect(res.data?.reviewStatus).toBe("PENDING_REVIEW");

    // Socket.IO events published through existing RealtimeEventBroadcaster interface
    expect(broadcastIncidentClusterUpdated).toHaveBeenCalledTimes(1);
    expect(broadcastNotification).toHaveBeenCalledTimes(1);
  });

  it("excludes closed/unrelated records deterministically and identifies nearby unrelated herds", async () => {
    const geminiGenerate = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        candidateIncidentId: null,
        relatedReportIds: ["rep-other-herd"],
        correlationStatus: "unrelated_reports",
        supportingSignals: ["Geographic proximity (~900m)"],
        contradictorySignals: [
          "Single lone tusker moving west vs herd of 8 with calves moving south",
        ],
        uncertainties: [],
        explanation:
          "Despite proximity, herd composition and opposing directions indicate two unrelated elephant groups.",
        requiresOfficerReview: true,
      } satisfies CorrelationModelOutput),
      modelVersion: "gemini-4-hydrogen",
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }],
    });

    const geminiClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
      clientFactory: () => ({
        models: { generateContent: geminiGenerate, get: vi.fn() },
      }),
    });

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });

    // 1. Only closed/resolved/irrelevant candidates -> deterministic short-circuit (Gemini NOT called)
    const filteredOutRes = await runtime.incidentCorrelation.correlateSpatialTemporal({
      targetReport: {
        reportId: "rep-t1",
        divisionId: "div-similipal",
        description: "3 elephants near forest gate",
        category: "elephant_sighting",
        status: "SUBMITTED",
        latitude: 21.842,
        longitude: 86.318,
        observedAt: "2026-12-12T06:30:00+05:30",
      },
      candidateReports: [
        {
          reportId: "rep-closed",
          divisionId: "div-similipal",
          description: "Old closed sighting",
          category: "elephant_sighting",
          status: "CLOSED",
          latitude: 21.842,
          longitude: 86.318,
          observedAt: "2026-12-12T06:20:00+05:30",
        },
        {
          reportId: "rep-irrelevant",
          divisionId: "div-similipal",
          description: "Fallen electric pole, no elephants",
          category: "no_incident_reported",
          status: "SUBMITTED",
          latitude: 21.842,
          longitude: 86.318,
          observedAt: "2026-12-12T06:25:00+05:30",
        },
      ],
      radiusMeters: 3000,
      timeWindowMinutes: 120,
      maxGpsUncertaintyBonusMeters: 500,
      persistDecision: true,
    });

    expect(filteredOutRes.data?.correlationStatus).toBe("unrelated_reports");
    expect(geminiGenerate).not.toHaveBeenCalled();

    // 2. Nearby active report of a clearly distinct elephant group -> Gemini classifies unrelated_reports
    const nearbyUnrelated = await runtime.incidentCorrelation.correlateSpatialTemporal({
      targetReport: {
        reportId: "rep-lone-tusker",
        divisionId: "div-similipal",
        description: "Single lone tusker moving west",
        category: "elephant_sighting",
        status: "SUBMITTED",
        latitude: 21.842,
        longitude: 86.318,
        observedAt: "2026-12-12T06:30:00+05:30",
        elephantCount: 1,
        movementDirection: "West",
      },
      candidateReports: [
        {
          reportId: "rep-other-herd",
          divisionId: "div-similipal",
          description: "Large herd of 8 elephants with calves moving south",
          category: "elephant_sighting",
          status: "VERIFIED",
          latitude: 21.848,
          longitude: 86.322,
          observedAt: "2026-12-12T06:25:00+05:30",
          elephantCount: 8,
          movementDirection: "South",
        },
      ],
      radiusMeters: 3000,
      timeWindowMinutes: 120,
      maxGpsUncertaintyBonusMeters: 500,
      persistDecision: true,
    });

    expect(nearbyUnrelated.data?.correlationStatus).toBe("unrelated_reports");
    expect(nearbyUnrelated.data?.contradictorySignals.length).toBeGreaterThan(0);
  });

  it("handles contradictory evidence, coarse GPS uncertainty, and officer confirm/reject API", async () => {
    const broadcastNotification = vi.fn(async () => {});
    const notifier = new SocketBroadcasterAnalysisNotifier({
      broadcastIncidentClusterUpdated: vi.fn(async () => {}),
      broadcastNotification,
    } as unknown as RealtimeEventBroadcaster);

    const geminiClient = makeMockGemini([
      {
        candidateIncidentId: "inc-c-1",
        relatedReportIds: ["rep-c-1"],
        correlationStatus: "possible_match",
        supportingSignals: ["Observed within 25 minutes near Salbari boundary"],
        contradictorySignals: [
          "Count mismatch: target=2 vs candidate=6",
          "Opposing movement directions reported",
        ],
        uncertainties: ["Poor GPS fix on target report"],
        explanation:
          "Proximity suggests possible relationship, but count and direction conflicts require officer verification.",
        requiresOfficerReview: true,
      },
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      evidenceNotifier: notifier,
      disableRedis: true,
    });

    setAIRuntimeForTesting(runtime);
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "off-corr-1",
      name: "Officer",
      email: "officer@example.com",
      role: "OFFICER",
      isActive: true,
    });

    // Target is 3200m away (outside base 3000m) but coarse GPS accuracy (450m) expands effective radius
    const postRes = await correlationsPost(
      new Request("http://localhost:3000/api/v1/ai/correlations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetReport: {
            reportId: "rep-c-2",
            divisionId: "div-similipal",
            description: "2 elephants near Salbari",
            category: "elephant_sighting",
            status: "SUBMITTED",
            latitude: 21.87,
            longitude: 86.318,
            gpsAccuracyMeters: 450,
            observedAt: "2026-12-12T06:45:00+05:30",
            elephantCount: 2,
            movementDirection: "North",
          },
          candidateReports: [
            {
              reportId: "rep-c-1",
              incidentId: "inc-c-1",
              divisionId: "div-similipal",
              description: "6 elephants moving south",
              category: "elephant_sighting",
              status: "VERIFIED",
              latitude: 21.842,
              longitude: 86.318,
              gpsAccuracyMeters: 20,
              observedAt: "2026-12-12T06:20:00+05:30",
              elephantCount: 6,
              movementDirection: "South",
            },
          ],
          radiusMeters: 3000,
          timeWindowMinutes: 120,
          maxGpsUncertaintyBonusMeters: 500,
        }),
      }),
    );

    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as {
      data: {
        correlationId: string;
        correlationStatus: string;
        contradictorySignals: string[];
        uncertainties: string[];
      };
    };
    expect(postJson.data.correlationStatus).toBe("possible_match");
    expect(postJson.data.contradictorySignals.length).toBeGreaterThan(0);
    expect(
      postJson.data.uncertainties.some((u) => u.includes("450m")),
    ).toBe(true);

    // Officer rejects correlation via PATCH
    const patchRes = await correlationsPatch(
      new Request("http://localhost:3000/api/v1/ai/correlations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          correlationId: postJson.data.correlationId,
          decision: "REJECTED_MATCH",
          reviewNotes: "Separate herd verified by range patrol.",
        }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as {
      data: { reviewStatus: string; reviewedByOfficerId: string };
    };
    expect(patchJson.data.reviewStatus).toBe("REJECTED_MATCH");
    expect(patchJson.data.reviewedByOfficerId).toBe("off-corr-1");

    // GET retrieves stored decision
    const getRes = await correlationsGet(
      new Request(
        `http://localhost:3000/api/v1/ai/correlations?correlationId=${postJson.data.correlationId}`,
      ),
    );
    expect(getRes.status).toBe(200);
    // Socket.IO notification emitted for both initial candidate & officer rejection
    expect(broadcastNotification).toHaveBeenCalledTimes(2);

    setAIRuntimeForTesting(null);
  });
});

