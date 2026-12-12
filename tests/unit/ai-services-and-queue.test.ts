import { describe, expect, it, vi } from "vitest";
import {
  createAIRuntime,
  InMemoryAIAnalysisStore,
  InMemoryAIAuditStore,
  InMemoryAIJobQueue,
  setAIRuntimeForTesting,
  type AIResponse,
} from "../../lib/ai";
import { GeminiClientService, type GenAIClientLike } from "../../lib/ai/services/gemini-client.service";
import { GET as aiHealthGet } from "../../app/api/v1/ai/health/route";
import { POST as aiJobsPost } from "../../app/api/v1/ai/jobs/route";
import { POST as aiAnalyzePost } from "../../app/api/v1/ai/analyze/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeServiceKeyDoNotUse987654";

function assertStandardAIResponseShape(res: AIResponse<unknown>) {
  expect(typeof res.success).toBe("boolean");
  expect(["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "REQUIRES_REVIEW"]).toContain(res.status);
  expect("data" in res).toBe(true);
  expect("error" in res).toBe(true);
  expect(typeof res.model).toBe("string");
  expect(typeof res.processingTime).toBe("number");
  expect(typeof res.requestId).toBe("string");
}

function makeMockGeminiClient(jsonPayloads: unknown[]): GeminiClientService {
  let idx = 0;
  const generateContent = vi.fn().mockImplementation(async () => {
    const next = jsonPayloads[Math.min(idx, jsonPayloads.length - 1)];
    idx += 1;
    return {
      text: typeof next === "string" ? next : JSON.stringify(next),
      modelVersion: "gemini-4-hydrogen",
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }],
    } as unknown as Awaited<ReturnType<GenAIClientLike["models"]["generateContent"]>>;
  });

  return new GeminiClientService({
    envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
    disableJitter: true,
    sleep: async () => {},
    clientFactory: () => ({
      models: {
        generateContent,
        get: vi.fn().mockResolvedValue({ name: "models/gemini-4-hydrogen" }),
      },
    }),
  });
}

describe("Member 4 AI Services, Audit, Background Queue & Auth", () => {
  it("runs image, voice, extraction, duplicate, correlation, summarization, planning, and briefing services with validation and audit", async () => {
    const analysisStore = new InMemoryAIAnalysisStore();
    const auditStore = new InMemoryAIAuditStore();

    const validPlanPayload = {
      incidentId: "inc-001",
      planSummary: "Coordinate northern corridor interception and hamlet alert.",
      priority: "CRITICAL",
      responseOptions: [
        {
          optionId: "opt-1",
          title: "Northern Perimeter Option",
          description: "Deploy Gaja-Alpha-1 via perimeter road",
          tradeoffs: ["14 min ETA"],
          patrolProposals: [
            {
              proposalId: "prop-1",
              teamId: "team-alpha",
              callSign: "Gaja-Alpha-1",
              objective: "Intercept herd",
              rationale: "Closest available team",
              requiresOfficerApproval: true,
            },
          ],
          alertDrafts: [
            {
              draftId: "alert-1",
              targetVillageIds: ["vil-001"],
              severity: "CRITICAL",
              headline: "Elephant herd nearby",
              messageBody: "Stay indoors",
              safetyInstructions: ["Avoid forest edge"],
              requiresOfficerApproval: true,
            },
          ],
          isRecommendedOption: true,
        },
      ],
      contingencyNotes: ["Bridge impassable"],
      patrolProposals: [],
      alertDrafts: [],
      requiresOfficerApproval: true,
      advisoryOnly: true,
    };

    const geminiClient = makeMockGeminiClient([
      // 1. Image Intelligence
      {
        possibleElephantPresent: true,
        visibleCountEstimate: {
          approximate: 4,
          min: 3,
          max: 5,
          multipleElephantsVisible: true,
          note: "Four elephants partially visible at field edge.",
        },
        imageQuality: {
          isBlurry: false,
          isDark: false,
          insufficientEvidence: false,
          qualityRating: "CLEAR",
          notes: ["Daylight lighting"],
        },
        evidenceConfidence: {
          level: "HIGH",
          visualBasis: "Distinct silhouettes, trunks, and ears visible.",
          calibrationNote: "Qualitative visual confidence only, not a calibrated probability.",
          isCalibratedProbability: false,
        },
        observations: {
          environmentalDetails: ["Paddy boundary", "Forest edge"],
          elephantIndicators: ["Four distinct bodies"],
          notes: ["Adult and smaller individuals"],
        },
        visibleHumanPresence: {
          detected: false,
          details: "No humans visible.",
        },
        uncertaintyNotes: ["Minor foliage occlusion"],
        suggestedRiskLevel: "HIGH",
        summary: "4 elephants possibly visible near paddy boundary.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // 2. Voice Intelligence
      {
        detectedLanguage: "or",
        speechDetected: true,
        audioQuality: "CLEAR",
        originalTranscript: "ଶାଳବଣୀ ଗାଁ ପାଖରେ ୫ଟି ହାତୀ ଦେଖାଯାଉଛନ୍ତି ।",
        translatedTranscript: "Five elephants are visible near Salbani village.",
        englishOperationalSummary: "Five elephants reported near Salbani village boundary.",
        odiaCitizenSummary: "ଶାଳବଣୀ ଗାଁ ପାଖରେ ୫ଟି ହାତୀ ଦେଖାଯାଇଥିବା ସୂଚନା ମିଳିଛି ।",
        incidentType: "elephant_sighting",
        incidentDescription: "Five elephants spotted near village boundary",
        reportedCount: 5,
        locationDescription: "Near Salbani village",
        nearbyLandmarks: ["Salbani village"],
        movementDirection: null,
        approximateSightingTime: null,
        peopleOrCropsAtRisk: true,
        urgencyIndicators: ["Near village boundary"],
        uncertaintyNotes: [],
        suggestedRiskLevel: "HIGH",
        confidence: 0.87,
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // 3. Structured Extraction
      {
        elephantCountEstimate: 6,
        herdBehavior: "Foraging near paddy field",
        damageOrConflictType: "CROP_RAIDING",
        locationClues: {
          villages: ["Salbari"],
          landmarks: ["Northern canal"],
          corridors: ["Similipal-Salbari"],
        },
        temporalHints: ["Dawn"],
        suggestedRiskLevel: "HIGH",
        confidence: 0.88,
        missingCriticalFields: ["Direction of travel"],
        summary: "Six elephants raiding paddy near Salbari northern canal.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // 4. Duplicate Detection
      {
        isLikelyDuplicate: true,
        duplicateConfidence: 0.9,
        matchedReportId: "rep-100",
        candidates: [
          {
            candidateReportId: "rep-100",
            similarityScore: 0.9,
            distanceMeters: 250,
            timeDeltaMinutes: 15,
            reasons: ["Same herd size near Salbari"],
          },
        ],
        recommendation: "MARK_DUPLICATE_FOR_REVIEW",
        summary: "Likely duplicate of rep-100 submitted 15 min earlier.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // 5. Incident Correlation
      {
        correlatedIncidentId: "inc-001",
        correlationScore: 0.85,
        correlationType: "CORROBORATING_SIGHTING",
        movementVectorSummary: "Moving southeast toward Salbari",
        sharedCorridorOrZone: "Northern Corridor",
        linkedReportIds: ["rep-101"],
        reasoning: "Within 500m of inc-001 updated 10m ago.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // 6. Incident Summarization
      {
        incidentId: "inc-001",
        shortSummary: "Active high-risk herd near Salbari.",
        shortSummaryOdia: "ଶାଳବଣୀ ପାଖରେ ଉଚ୍ଚ-ବିପଦ ହାତୀ ଦଳ ସକ୍ରିୟ ଅଛନ୍ତି।",
        detailedSummary: "Verified incident inc-001 with corroborating sightings.",
        detailedSummaryOdia: "ଯାଞ୍ଚ ହୋଇଥିବା ଘଟଣା inc-001 ଏବଂ ସମ୍ପୃକ୍ତ ରିପୋର୍ଟ।",
        confirmedFacts: [
          {
            statement: "Incident inc-001 verified by officer",
            source: "EXISTING_DATABASE",
            timestamp: "2026-12-12T07:00:00+05:30",
          },
        ],
        reportedClaims: [
          {
            statement: "One unverified audio note mentions 8 elephants",
            source: "AUDIO_EVIDENCE",
            timestamp: "2026-12-12T06:45:00+05:30",
          },
        ],
        uncertainties: ["Exact calf count unconfirmed"],
        contradictions: [],
        missingInformation: ["Responder ETA"],
        relatedReportCount: 1,
        elephantCountSummary: {
          minReported: null,
          maxReported: null,
          verifiedCount: null,
          explanation: "No numeric counts attached to structured report.",
        },
        nearbySettlementsSummary: "No backend geospatial settlement data provided.",
        responderAssignmentSummary: "No active assignments.",
        chronologicalTimeline: [
          {
            timestamp: "2026-12-12T07:00:00+05:30",
            event: "Herd reported at Salbari",
            category: "REPORT",
            verified: true,
          },
        ],
        operationalStatus: "VERIFIED",
        recommendedOfficerAttention: ["Confirm bridge detour"],
        confidence: 0.9,
        advisoryOnly: true,
      },
      // 7. AI Planning
      validPlanPayload,
      // 8. Situation Briefing
      {
        briefingTitle: "Evening Shift Situation Brief",
        divisionId: "div-similipal",
        overallThreatLevel: "HIGH",
        executiveBrief: "One critical incident active near Salbari.",
        hotspotSummaries: [
          {
            areaName: "Salbari Sector",
            incidentIds: ["inc-001"],
            riskLevel: "HIGH",
            summary: "Crop-edge movement detected.",
          },
        ],
        patrolReadinessNotes: "2 teams available.",
        pendingHumanDecisions: ["Review northern corridor dispatch proposal"],
        publicAdvisoryDrafts: [],
        requiresOfficerApproval: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      analysisStore,
      auditStore,
      disableRedis: true,
    });

    const imgRes = await runtime.imageIntelligence.analyzeImage(
      {
        reportId: "rep-img-1",
        image: { mimeType: "image/jpeg", dataBase64: "AQID" },
      },
      { actorUserId: "off-1", actorRole: "OFFICER" },
    );
    assertStandardAIResponseShape(imgRes);
    expect(imgRes.success).toBe(true);
    expect(imgRes.status).toBe("REQUIRES_REVIEW");
    expect(imgRes.data?.requiresHumanVerification).toBe(true);
    const savedImgAnalyses = await analysisStore.listByReportId("rep-img-1");
    expect(savedImgAnalyses).toHaveLength(1);
    expect(savedImgAnalyses[0]?.requiresHumanVerification).toBe(true);

    const voiceRes = await runtime.voiceIntelligence.analyzeVoice({
      reportId: "rep-voice-1",
      audio: { mimeType: "audio/ogg", dataBase64: "AQID" },
    });
    assertStandardAIResponseShape(voiceRes);
    expect(voiceRes.success).toBe(true);
    expect(voiceRes.data?.detectedLanguage).toBe("or");
    expect(voiceRes.data?.requiresHumanVerification).toBe(true);

    const extractRes = await runtime.structuredExtraction.extract({
      rawText: "6 elephants near Salbari northern canal at dawn eating paddy",
      sourceType: "CITIZEN_REPORT",
    });
    assertStandardAIResponseShape(extractRes);
    expect(extractRes.success).toBe(true);
    expect(extractRes.data?.damageOrConflictType).toBe("CROP_RAIDING");

    const dupRes = await runtime.duplicateDetection.detectDuplicates({
      targetReport: {
        reportId: "rep-101",
        description: "5 elephants near Salbari",
        latitude: 21.842,
        longitude: 86.318,
        observedAt: "2026-12-12T07:15:00+05:30",
      },
      candidateReports: [
        {
          reportId: "rep-100",
          description: "5 elephants near Salbari boundary",
          latitude: 21.843,
          longitude: 86.319,
          observedAt: "2026-12-12T07:00:00+05:30",
        },
      ],
      maxRadiusMeters: 2500,
      timeWindowMinutes: 180,
    });
    assertStandardAIResponseShape(dupRes);
    expect(dupRes.success).toBe(true);
    expect(dupRes.status).toBe("REQUIRES_REVIEW");
    expect(dupRes.data?.isLikelyDuplicate).toBe(true);

    const corrRes = await runtime.incidentCorrelation.correlate({
      report: {
        reportId: "rep-101",
        description: "Herd moving east",
        latitude: 21.842,
        longitude: 86.318,
        observedAt: "2026-12-12T07:15:00+05:30",
      },
      activeIncidents: [
        {
          incidentId: "inc-001",
          title: "Salbari Herd",
          latitude: 21.841,
          longitude: 86.317,
          riskLevel: "HIGH",
          status: "VERIFIED",
          updatedAt: "2026-12-12T07:05:00+05:30",
        },
      ],
    });
    assertStandardAIResponseShape(corrRes);
    expect(corrRes.success).toBe(true);
    expect(corrRes.data?.correlatedIncidentId).toBe("inc-001");

    const sumRes = await runtime.incidentSummarization.summarize({
      incidentId: "inc-001",
      title: "Salbari Herd",
      status: "VERIFIED",
      riskLevel: "HIGH",
      verified: true,
      location: { lat: 21.842, lng: 86.318 },
      triggerReason: "INITIAL",
      reports: [
        {
          reportId: "rep-100",
          description: "Herd at Salbari",
          status: "VERIFIED",
          observedAt: "2026-12-12T07:00:00+05:30",
        },
      ],
      unifiedExtractions: [],
      imageAnalyses: [],
      voiceTranscripts: [],
      nearbySettlements: [],
      assignments: [],
      historicalEvents: [],
      timelineNotes: ["06:15 Report received"],
    });
    assertStandardAIResponseShape(sumRes);
    expect(sumRes.success).toBe(true);

    const planRes = await runtime.aiPlanning.generatePlan({
      incidentId: "inc-001",
      incidentSummary: {
        title: "Salbari Herd",
        priority: "CRITICAL",
        location: { lat: 21.842, lng: 86.318 },
        verified: true,
      },
      nearbyVillages: [],
      candidateTeams: [],
      activeObstructions: [],
    });
    assertStandardAIResponseShape(planRes);
    expect(planRes.success).toBe(true);
    expect(planRes.status).toBe("REQUIRES_REVIEW");
    expect(planRes.data?.requiresOfficerApproval).toBe(true);

    const briefRes = await runtime.situationBriefing.generateBriefing({
      divisionId: "div-similipal",
      shiftWindowLabel: "Evening Shift",
      activeIncidents: [],
      pendingReportsCount: 2,
      availablePatrolCount: 2,
      busyPatrolCount: 1,
      activeObstructionsCount: 1,
      recentAlertsCount: 0,
    });
    assertStandardAIResponseShape(briefRes);
    expect(briefRes.success).toBe(true);
    expect(briefRes.status).toBe("REQUIRES_REVIEW");

    // Verify all 8 operations were audited
    const audits = await auditStore.listRecent(20);
    expect(audits).toHaveLength(8);
  });

  it("short-circuits duplicate detection when no candidates are within spatial-temporal window", async () => {
    const geminiClient = makeMockGeminiClient([]);
    const runtime = createAIRuntime({ geminiClient, disableRedis: true });

    const res = await runtime.duplicateDetection.detectDuplicates({
      targetReport: {
        reportId: "rep-1",
        description: "Elephant near Salbari",
        latitude: 21.842,
        longitude: 86.318,
        observedAt: "2026-12-12T07:00:00+05:30",
      },
      candidateReports: [
        {
          reportId: "rep-far",
          description: "Elephant 50km away",
          latitude: 22.4,
          longitude: 86.9,
          observedAt: "2026-12-12T07:05:00+05:30",
        },
      ],
      maxRadiusMeters: 2000,
      timeWindowMinutes: 120,
    });

    expect(res.success).toBe(true);
    expect(res.data?.isLikelyDuplicate).toBe(false);
    expect(res.data?.recommendation).toBe("KEEP_SEPARATE");
    expect(res.model).toBe("deterministic-prefilter");
  });

  it("enforces Commander safety boundaries and wraps evaluation in AIResponse", async () => {
    const geminiClient = makeMockGeminiClient([]);
    const runtime = createAIRuntime({
      geminiClient,
      disableRedis: true,
      commanderProviderOverride: {
        providerName: "mock-commander",
        async generate() {
          return {
            structuredOutput: {
              recommendationId: "rec-cmd-1",
              incidentId: "inc-001",
              triggeredByEventId: "evt-ver-1",
              situationSummary: "Verified herd near Salbari.",
              priority: "HIGH",
              affectedSettlements: [],
              recommendedActions: [
                {
                  actionId: "act-1",
                  actionType: "DISPATCH_PATROL",
                  description: "Propose Gaja-Alpha-1",
                  requiresOfficerApproval: true,
                },
              ],
              responseOptions: [],
              reasoning: "Based on verified sighting.",
              evidenceReferences: [],
              createdAt: "2026-12-12T07:15:00+05:30",
              reviewStatus: "PENDING_REVIEW",
            },
            toolCalls: [],
            finishReason: "STOP",
            modelId: "mock-model",
          };
        },
      },
    });

    // Unverified report ignored cleanly
    const ignored = await runtime.aiCommander.evaluateEvent({
      eventId: "evt-unv-1",
      eventType: "INCIDENT_REPORTED",
      timestamp: "2026-12-12T07:00:00+05:30",
      incidentId: "inc-001",
      payload: {
        reportedByRole: "CITIZEN",
        location: { lat: 21.84, lng: 86.31 },
        summary: "Citizen saw elephants",
        isVerified: false,
      },
    });
    expect(ignored.success).toBe(true);
    expect(ignored.data?.evaluated).toBe(false);

    // Verified event produces PENDING_REVIEW recommendation stored separately
    const evaluated = await runtime.aiCommander.evaluateEvent({
      eventId: "evt-ver-1",
      eventType: "SIGHTING_VERIFIED",
      timestamp: "2026-12-12T07:05:00+05:30",
      incidentId: "inc-001",
      payload: {
        sightingId: "sight-101",
        verifiedByOfficerId: "off-1",
        location: { lat: 21.842, lng: 86.318 },
      },
    });
    expect(evaluated.success).toBe(true);
    expect(evaluated.status).toBe("REQUIRES_REVIEW");
    expect(evaluated.data?.recommendation?.reviewStatus).toBe("PENDING_REVIEW");
    const saved = await runtime.recommendationStore.getRecommendationById("rec-cmd-1");
    expect(saved?.recommendationId).toBe("rec-cmd-1");
  });

  it("processes background AI jobs via queue & worker with idempotent dedupe and retries", async () => {
    const queue = new InMemoryAIJobQueue();
    const geminiClient = makeMockGeminiClient([
      {
        elephantCountEstimate: 3,
        herdBehavior: "Crossing road",
        damageOrConflictType: "CORRIDOR_CROSSING",
        locationClues: { villages: ["Jamuna"], landmarks: [], corridors: [] },
        temporalHints: ["Night"],
        suggestedRiskLevel: "MEDIUM",
        confidence: 0.8,
        missingCriticalFields: [],
        summary: "Three elephants crossing road near Jamuna.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      jobQueue: queue,
    });

    const enq1 = await runtime.jobQueue.enqueue({
      jobType: "STRUCTURED_EXTRACTION",
      payload: {
        rawText: "3 elephants crossing road near Jamuna at night",
        sourceType: "CITIZEN_REPORT",
      },
      dedupeKey: "report-jamuna-1",
    });
    const enq2 = await runtime.jobQueue.enqueue({
      jobType: "STRUCTURED_EXTRACTION",
      payload: {
        rawText: "3 elephants crossing road near Jamuna at night",
        sourceType: "CITIZEN_REPORT",
      },
      dedupeKey: "report-jamuna-1",
    });

    expect(enq1.success).toBe(true);
    expect(enq1.status).toBe("QUEUED");
    expect(enq2.data?.jobId).toBe(enq1.data?.jobId);

    const processed = await runtime.worker.drainQueue();
    expect(processed).toHaveLength(1);
    expect(processed[0]?.status).toBe("COMPLETED");

    const statusRes = await runtime.jobQueue.getJobStatus(enq1.data!.jobId);
    expect(statusRes.success).toBe(true);
    expect(statusRes.status).toBe("COMPLETED");
    expect(statusRes.data?.result?.success).toBe(true);

    // Failed retryable job re-queues and moves to dead-letter after maxAttempts
    const failQueue = new InMemoryAIJobQueue();
    const failingGemini = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockRejectedValue(new Error("Service unavailable 503")),
          get: vi.fn(),
        },
      }),
    });
    const failRuntime = createAIRuntime({
      geminiClient: failingGemini,
      jobQueue: failQueue,
    });

    const failEnq = await failQueue.enqueue({
      jobType: "STRUCTURED_EXTRACTION",
      payload: { rawText: "Elephant near village", sourceType: "CITIZEN_REPORT" },
      maxAttempts: 2,
    });
    expect(failEnq.success).toBe(true);

    const firstTry = await failRuntime.worker.processNextJob();
    expect(firstTry?.status).toBe("QUEUED");
    expect(firstTry?.attempts).toBe(1);

    const secondTry = await failRuntime.worker.processNextJob();
    expect(secondTry?.status).toBe("FAILED");
    expect(secondTry?.attempts).toBe(2);
    const stats = await failQueue.getStats();
    expect(stats.deadLetterCount).toBe(1);
  });

  it("rejects AI planning outputs that violate requiresOfficerApproval=true", async () => {
    const geminiClient = makeMockGeminiClient([
      {
        incidentId: "inc-001",
        planSummary: "Unauthorized auto-dispatch",
        priority: "HIGH",
        responseOptions: [
          {
            optionId: "opt-1",
            title: "Auto option",
            description: "Desc",
            tradeoffs: ["None"],
            patrolProposals: [
              {
                proposalId: "prop-1",
                teamId: "team-alpha",
                callSign: "Gaja-Alpha-1",
                objective: "Dispatch",
                rationale: "Closest",
                requiresOfficerApproval: false,
              },
            ],
            alertDrafts: [],
            isRecommendedOption: true,
          },
        ],
        contingencyNotes: [],
        patrolProposals: [],
        alertDrafts: [],
        requiresOfficerApproval: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });
    const res = await runtime.aiPlanning.generatePlan({
      incidentId: "inc-001",
      incidentSummary: {
        title: "Salbari Herd",
        priority: "HIGH",
        location: { lat: 21.842, lng: 86.318 },
        verified: true,
      },
      nearbyVillages: [],
      candidateTeams: [],
      activeObstructions: [],
    });

    expect(res.success).toBe(false);
    expect(res.status).toBe("FAILED");
    expect(res.error?.code).toBe("MALFORMED_RESPONSE");
  });

  it("enforces OFFICER/ADMIN authorization on /api/v1/ai routes", async () => {
    const mockedGetCurrentUser = vi.mocked(getCurrentUser);

    // Unauthenticated -> 401
    mockedGetCurrentUser.mockResolvedValueOnce(null);
    const unauthRes = await aiHealthGet();
    expect(unauthRes.status).toBe(401);

    // Citizen -> 403
    mockedGetCurrentUser.mockResolvedValueOnce({
      id: "cit-1",
      name: "Citizen",
      email: "c@example.com",
      role: "CITIZEN",
      isActive: true,
    });
    const forbiddenRes = await aiJobsPost(
      new Request("http://localhost:3000/api/v1/ai/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    // Officer -> 200 on /api/v1/ai/health using test runtime
    const runtime = createAIRuntime({
      geminiClient: makeMockGeminiClient([]),
      disableRedis: true,
    });
    setAIRuntimeForTesting(runtime);

    mockedGetCurrentUser.mockResolvedValueOnce({
      id: "off-1",
      name: "Officer",
      email: "o@example.com",
      role: "OFFICER",
      isActive: true,
    });
    const okHealth = await aiHealthGet();
    expect(okHealth.status).toBe(200);
    const okJson = (await okHealth.json()) as AIResponse<{ healthStatus: string }>;
    expect(okJson.success).toBe(true);
    expect(okJson.data?.healthStatus).toBe("healthy");

    // Officer -> 400 validation error on invalid analyze payload
    mockedGetCurrentUser.mockResolvedValueOnce({
      id: "off-1",
      name: "Officer",
      email: "o@example.com",
      role: "OFFICER",
      isActive: true,
    });
    const badAnalyze = await aiAnalyzePost(
      new Request("http://localhost:3000/api/v1/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "UNKNOWN_OP" }),
      }),
    );
    expect(badAnalyze.status).toBe(400);

    setAIRuntimeForTesting(null);
  });
});
