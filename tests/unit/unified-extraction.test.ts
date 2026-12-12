import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import {
  createAIRuntime,
  InMemoryAIAnalysisStore,
  InMemoryUnifiedExtractionStore,
  setAIRuntimeForTesting,
  type UnifiedExtractionModelOutput,
} from "../../lib/ai";
import {
  GeminiClientService,
  type GenAIClientLike,
} from "../../lib/ai/services/gemini-client.service";
import {
  GET as extractionsGet,
  POST as extractionsPost,
} from "../../app/api/v1/ai/extractions/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeUnifiedKey123456";

function makeValidModelOutput(
  overrides: Partial<UnifiedExtractionModelOutput> = {},
): UnifiedExtractionModelOutput {
  return {
    incidentCategory: {
      value: "crop_damage",
      source: "CITIZEN_INPUT",
      evidenceCategory: "REPORTED",
    },
    reportedElephantCount: {
      value: 2,
      source: "CITIZEN_INPUT",
      evidenceCategory: "REPORTED",
    },
    locationDescription: {
      value: "Salbari paddy boundary",
      source: "EXISTING_DATABASE",
      evidenceCategory: "VERIFIED_FACT",
    },
    reportedMovementDirection: {
      value: "Northeast",
      source: "AUDIO_EVIDENCE",
      evidenceCategory: "REPORTED",
    },
    sightingTimestamp: {
      value: "2026-12-12T06:30:00+05:30",
      source: "GPS_METADATA",
      evidenceCategory: "DEVICE_METADATA",
    },
    environmentalObservations: [
      {
        observation: "Paddy crop edge bordering forest line",
        source: "IMAGE_EVIDENCE",
        evidenceCategory: "AI_OBSERVED",
      },
    ],
    potentialHumanExposure: {
      value: {
        level: "HIGH",
        rationale: "Proximity to village agricultural plots.",
      },
      source: "CITIZEN_INPUT",
      evidenceCategory: "REPORTED",
    },
    potentialCropExposure: {
      value: {
        level: "HIGH",
        rationale: "Elephants reported entering paddy field.",
      },
      source: "AUDIO_EVIDENCE",
      evidenceCategory: "REPORTED",
    },
    evidenceReferences: [
      {
        source: "CITIZEN_INPUT",
        referenceId: "rep-u-1",
        summary: "Citizen text report describing 2 elephants",
        evidenceCategory: "REPORTED",
      },
      {
        source: "IMAGE_EVIDENCE",
        referenceId: "evid-img-1",
        summary: "Gemini image analysis observed 1 elephant",
        evidenceCategory: "AI_OBSERVED",
      },
      {
        source: "AUDIO_EVIDENCE",
        referenceId: "evid-voice-1",
        summary: "Odia voice transcript mentioning 3 elephants",
        evidenceCategory: "REPORTED",
      },
      {
        source: "GPS_METADATA",
        referenceId: null,
        summary: "Device GPS 21.842, 86.318 (+/- 12m)",
        evidenceCategory: "DEVICE_METADATA",
      },
    ],
    contradictions: [
      {
        contradictionId: "ctr-loc-1",
        field: "locationDescription",
        sources: ["AUDIO_EVIDENCE", "GPS_METADATA"],
        description: "Voice note mentions northern canal while GPS places device near southern hamlet.",
        severity: "MEDIUM",
        flaggedForOfficerReview: true,
      },
    ],
    missingInformation: [],
    uncertaintyNotes: ["Visual count partially occluded by trees"],
    epistemicDistinction: {
      reportedClaims: ["Citizen reported 2 elephants", "Audio reported 3 elephants"],
      aiObservedSignals: ["Image analysis observed 1 visible elephant"],
      verifiedFacts: ["Existing database confirms Salbari village boundary"],
    },
    requiresHumanVerification: true,
    advisoryOnly: true,
    ...overrides,
  };
}

function makeMockGeminiFromResponses(responses: Array<string | Error>): GeminiClientService {
  let idx = 0;
  const generateContent = vi.fn().mockImplementation(async () => {
    const item = responses[Math.min(idx, responses.length - 1)];
    idx += 1;
    if (item instanceof Error) {
      throw item;
    }
    return {
      text: item,
      modelVersion: "gemini-4-hydrogen",
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: item }] } }],
    } as unknown as Awaited<ReturnType<GenAIClientLike["models"]["generateContent"]>>;
  });

  return new GeminiClientService({
    envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
    disableJitter: true,
    sleep: async () => {},
    clientFactory: () => ({
      models: {
        generateContent,
        get: vi.fn(),
      },
    }),
  });
}

describe("Unified Multimodal Incident Intelligence Extraction Engine", () => {
  it("combines multiple evidence sources, attributes sources, flags contradictions, locks device GPS, and persists separately", async () => {
    const extractionStore = new InMemoryUnifiedExtractionStore();
    const analysisStore = new InMemoryAIAnalysisStore();
    const geminiClient = makeMockGeminiFromResponses([
      JSON.stringify(makeValidModelOutput()),
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      extractionStore,
      analysisStore,
      disableRedis: true,
    });

    const res = await runtime.unifiedIntelligence.extract({
      reportId: "rep-u-1",
      incidentId: "inc-u-1",
      citizenDescription: "Two elephants damaging paddy near Salbari",
      citizenReportedCount: 2,
      imageEvidenceId: "evid-img-1",
      imageAnalysis: {
        possibleElephantPresent: true,
        visibleCountEstimate: {
          approximate: 1,
          min: 1,
          max: 2,
          multipleElephantsVisible: false,
          note: "One elephant clearly visible, possible second obscured.",
        },
        imageQuality: {
          isBlurry: false,
          isDark: false,
          insufficientEvidence: false,
          qualityRating: "CLEAR",
          notes: ["Daylight"],
        },
        evidenceConfidence: {
          level: "MEDIUM",
          visualBasis: "Single elephant silhouette clear.",
          calibrationNote: "Not calibrated probability.",
          isCalibratedProbability: false,
        },
        observations: {
          environmentalDetails: ["Paddy field edge"],
          elephantIndicators: ["Trunk visible"],
          notes: [],
        },
        visibleHumanPresence: { detected: false, details: "None" },
        uncertaintyNotes: ["Foliage"],
        suggestedRiskLevel: "HIGH",
        summary: "1 elephant visible",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      voiceEvidenceId: "evid-voice-1",
      voiceAnalysis: {
        detectedLanguage: "or",
        speechDetected: true,
        audioQuality: "CLEAR",
        originalTranscript: "ତିନୋଟି ହାତୀ ଦେଖାଯାଉଛନ୍ତି।",
        translatedTranscript: "Three elephants are visible moving northeast.",
        englishOperationalSummary: "3 elephants reported moving northeast.",
        odiaCitizenSummary: "୩ଟି ହାତୀ ଉତ୍ତର-ପୂର୍ବ ଦିଗକୁ ଯାଉଛନ୍ତି।",
        incidentType: "crop_damage",
        incidentDescription: "3 elephants moving northeast",
        reportedCount: 3,
        locationDescription: "Northern canal",
        nearbyLandmarks: ["Northern canal"],
        movementDirection: "Northeast",
        approximateSightingTime: null,
        peopleOrCropsAtRisk: true,
        urgencyIndicators: ["Crop field"],
        uncertaintyNotes: [],
        suggestedRiskLevel: "HIGH",
        confidence: 0.85,
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      gpsCoordinates: { lat: 21.842, lng: 86.318 },
      gpsAccuracyMeters: 12,
      submissionTimestamp: "2026-12-12T06:30:00+05:30",
      existingDatabaseContext: {
        village: "Salbari",
        district: "Mayurbhanj",
        verifiedByOfficer: true,
      },
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe("REQUIRES_REVIEW");
    expect(res.data?.deviceGps).toEqual({
      coordinates: { lat: 21.842, lng: 86.318 },
      accuracyMeters: 12,
      source: "GPS_METADATA",
      overwrittenByAI: false,
    });
    // Deterministic count contradiction safeguard appended count mismatch alongside location mismatch
    expect(res.data?.contradictions.length).toBeGreaterThanOrEqual(2);
    expect(
      res.data?.contradictions.some((c) => c.field === "reportedElephantCount"),
    ).toBe(true);
    expect(res.data?.epistemicDistinction.verifiedFacts.length).toBeGreaterThan(0);
    expect(res.data?.requiresHumanVerification).toBe(true);

    // Persisted separately in extractionStore + AIAnalysis
    const byReport = await extractionStore.listByReportId("rep-u-1");
    expect(byReport).toHaveLength(1);
    const analyses = await analysisStore.listByReportId("rep-u-1");
    expect(analyses).toHaveLength(1);
  });

  it("preserves missing values as null without inventing fields", async () => {
    const geminiClient = makeMockGeminiFromResponses([
      JSON.stringify(
        makeValidModelOutput({
          reportedElephantCount: {
            value: null,
            source: null,
            evidenceCategory: null,
          },
          reportedMovementDirection: {
            value: null,
            source: null,
            evidenceCategory: null,
          },
          missingInformation: [
            "Elephant count not provided",
            "Movement direction not provided",
            "Device GPS coordinates not provided",
          ],
          contradictions: [],
        }),
      ),
    ]);

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });
    const res = await runtime.unifiedIntelligence.extract({
      citizenDescription: "Heard elephants trumpeting near Salbari forest edge",
      submissionTimestamp: "2026-12-12T06:30:00+05:30",
    });

    expect(res.success).toBe(true);
    expect(res.data?.reportedElephantCount.value).toBeNull();
    expect(res.data?.reportedMovementDirection.value).toBeNull();
    expect(res.data?.deviceGps.coordinates).toBeNull();
    expect(res.data?.missingInformation.length).toBeGreaterThan(0);
  });

  it("performs bounded correction on invalid JSON and incorrect data types, and rejects if unrecoverable", async () => {
    // 1. Invalid JSON followed by valid JSON on correction attempt 1
    const recoveredFromJson = makeMockGeminiFromResponses([
      "{ broken json",
      JSON.stringify(makeValidModelOutput({ contradictions: [] })),
    ]);
    const runtime1 = createAIRuntime({
      geminiClient: recoveredFromJson,
      disableRedis: true,
    });
    const res1 = await runtime1.unifiedIntelligence.extract({
      citizenDescription: "Elephant near Salbari",
      submissionTimestamp: "2026-12-12T06:30:00+05:30",
    });
    expect(res1.success).toBe(true);
    expect(res1.data?.correctionAttemptsUsed).toBe(1);

    // 2. Wrong data type (reportedElephantCount.value is string instead of number/null) -> repaired on attempt 1
    const badTypeObj = makeValidModelOutput({ contradictions: [] }) as unknown as Record<string, unknown>;
    badTypeObj.reportedElephantCount = {
      value: "many",
      source: "CITIZEN_INPUT",
      evidenceCategory: "REPORTED",
    };
    const recoveredFromType = makeMockGeminiFromResponses([
      JSON.stringify(badTypeObj),
      JSON.stringify(makeValidModelOutput({ contradictions: [] })),
    ]);
    const runtime2 = createAIRuntime({
      geminiClient: recoveredFromType,
      disableRedis: true,
    });
    const res2 = await runtime2.unifiedIntelligence.extract({
      citizenDescription: "Elephant near Salbari",
      submissionTimestamp: "2026-12-12T06:30:00+05:30",
    });
    expect(res2.success).toBe(true);
    expect(res2.data?.correctionAttemptsUsed).toBe(1);

    // 3. Exhausting bounded correction attempts -> rejects cleanly & does NOT persist
    const extractionStore = new InMemoryUnifiedExtractionStore();
    const unrecoverable = makeMockGeminiFromResponses([
      JSON.stringify(badTypeObj),
      JSON.stringify(badTypeObj),
      JSON.stringify(badTypeObj),
    ]);
    const runtime3 = createAIRuntime({
      geminiClient: unrecoverable,
      extractionStore,
      disableRedis: true,
    });
    const res3 = await runtime3.unifiedIntelligence.extract({
      reportId: "rep-bad-type",
      citizenDescription: "Elephant near Salbari",
      submissionTimestamp: "2026-12-12T06:30:00+05:30",
    });
    expect(res3.success).toBe(false);
    expect(res3.status).toBe("FAILED");
    expect(res3.error?.code).toBe("MALFORMED_RESPONSE");
    expect(await extractionStore.listByReportId("rep-bad-type")).toHaveLength(0);
  });

  it("handles unavailable Gemini API cleanly", async () => {
    const geminiClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockRejectedValue(
            new ApiError({ status: 503, message: "Service unavailable" }),
          ),
          get: vi.fn(),
        },
      }),
    });

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });
    const res = await runtime.unifiedIntelligence.extract({
      citizenDescription: "Elephant near village",
      submissionTimestamp: "2026-12-12T06:30:00+05:30",
    });

    expect(res.success).toBe(false);
    expect(res.status).toBe("FAILED");
    expect(res.error?.code).toBe("MODEL_UNAVAILABLE");
  });

  it("exposes authorized POST & GET /api/v1/ai/extractions endpoints", async () => {
    const mockedUser = vi.mocked(getCurrentUser);
    mockedUser.mockResolvedValue({
      id: "off-u-1",
      name: "Officer",
      email: "o@example.com",
      role: "OFFICER",
      isActive: true,
    });

    const geminiClient = makeMockGeminiFromResponses([
      JSON.stringify(makeValidModelOutput({ contradictions: [] })),
    ]);
    const runtime = createAIRuntime({ geminiClient, disableRedis: true });
    setAIRuntimeForTesting(runtime);

    const postRes = await extractionsPost(
      new Request("http://localhost:3000/api/v1/ai/extractions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId: "rep-api-1",
          incidentId: "inc-api-1",
          citizenDescription: "2 elephants near Salbari",
          submissionTimestamp: "2026-12-12T06:30:00+05:30",
        }),
      }),
    );
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as {
      data: { extractionId: string; reportId: string };
    };
    expect(postJson.data.extractionId).toBeTruthy();

    const getByIdRes = await extractionsGet(
      new Request(
        `http://localhost:3000/api/v1/ai/extractions?extractionId=${postJson.data.extractionId}`,
      ),
    );
    expect(getByIdRes.status).toBe(200);

    const getByReportRes = await extractionsGet(
      new Request("http://localhost:3000/api/v1/ai/extractions?reportId=rep-api-1"),
    );
    expect(getByReportRes.status).toBe(200);
    const reportJson = (await getByReportRes.json()) as {
      data: { count: number };
    };
    expect(reportJson.data.count).toBe(1);

    setAIRuntimeForTesting(null);
  });
});

