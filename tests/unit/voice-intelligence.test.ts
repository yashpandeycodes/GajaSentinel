import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import {
  createAIRuntime,
  InMemoryAIAnalysisStore,
  InMemoryEvidenceStorageAdapter,
  setAIRuntimeForTesting,
  SocketBroadcasterAnalysisNotifier,
} from "../../lib/ai";
import {
  GeminiClientService,
  type GenAIClientLike,
} from "../../lib/ai/services/gemini-client.service";
import type { RealtimeEventBroadcaster } from "../../src/socket/event-broadcaster";
import {
  GET as voiceStatusGet,
  POST as voiceUploadPost,
} from "../../app/api/v1/ai/sightings/voice/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeVoiceKey123456";

function makeValidOggBuffer(seed = 1): Buffer {
  return Buffer.concat([Buffer.from("OggS", "ascii"), Buffer.alloc(128, seed)]);
}

function makeValidWavBuffer(seed = 2): Buffer {
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(132, 4);
  header.write("WAVE", 8, "ascii");
  return Buffer.concat([header, Buffer.alloc(128, seed)]);
}

function makeValidM4aBuffer(seed = 3): Buffer {
  const header = Buffer.alloc(12);
  header.write("ftyp", 4, "ascii");
  header.write("M4A ", 8, "ascii");
  return Buffer.concat([header, Buffer.alloc(128, seed)]);
}

function makeMockGeminiClient(outputs: unknown[]): GeminiClientService {
  let idx = 0;
  const generateContent = vi.fn().mockImplementation(async () => {
    const payload = outputs[Math.min(idx, outputs.length - 1)];
    idx += 1;
    return {
      text: JSON.stringify(payload),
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
        get: vi.fn(),
      },
    }),
  });
}

describe("Odia Multilingual Voice Intelligence System", () => {
  it("processes an Odia voice recording, preserves original audio & transcript, generates English & Odia summaries, persists AIAnalysis, and notifies via Socket.IO", async () => {
    const storage = new InMemoryEvidenceStorageAdapter();
    const analysisStore = new InMemoryAIAnalysisStore();
    const broadcastNotification = vi.fn(async () => {});
    const notifier = new SocketBroadcasterAnalysisNotifier({
      broadcastNotification,
    } as unknown as RealtimeEventBroadcaster);

    const odiaTranscript =
      "ସକାଳ ୬ଟାରେ ଶାଳବଣୀ ଧାନବିଲ ପାଖରେ ୪ଟି ହାତୀ ପଶିଛନ୍ତି, ଉତ୍ତର ଦିଗକୁ ଯାଉଛନ୍ତି।";

    const geminiClient = makeMockGeminiClient([
      {
        detectedLanguage: "or",
        speechDetected: true,
        audioQuality: "CLEAR",
        originalTranscript: odiaTranscript,
        translatedTranscript:
          "At 6 AM, 4 elephants entered near the Salbani paddy field and are moving north.",
        englishOperationalSummary:
          "4 elephants reported near Salbani paddy field at 6 AM moving north; crops at risk.",
        odiaCitizenSummary:
          "ସକାଳ ୬ଟାରେ ଶାଳବଣୀ ଧାନବିଲ ପାଖରେ ୪ଟି ହାତୀ ଉତ୍ତର ଦିଗକୁ ଯାଉଥିବା ସୂଚନା ମିଳିଛି।",
        incidentType: "crop_damage",
        incidentDescription: "4 elephants entered near Salbani paddy field moving north",
        reportedCount: 4,
        locationDescription: "Near Salbani paddy field",
        nearbyLandmarks: ["Salbani paddy field"],
        movementDirection: "North",
        approximateSightingTime: "06:00 AM",
        peopleOrCropsAtRisk: true,
        urgencyIndicators: ["Elephants inside paddy crop area"],
        uncertaintyNotes: [],
        suggestedRiskLevel: "HIGH",
        confidence: 0.92,
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      analysisStore,
      evidenceStorage: storage,
      evidenceNotifier: notifier,
      disableRedis: true,
    });

    const audioBytes = makeValidOggBuffer(10);
    const res = await runtime.sightingVoicePipeline.ingestAndAnalyze(
      {
        bytes: audioBytes,
        declaredMimeType: "audio/ogg",
        originalFilename: "odia-field-note.ogg",
        reportId: "rep-odia-1",
        divisionId: "div-similipal",
      },
      { actorUserId: "cit-or-1", actorRole: "CITIZEN" },
    );

    expect(res.success).toBe(true);
    expect(res.status).toBe("REQUIRES_REVIEW");
    expect(res.data?.workflowStatus).toBe("COMPLETED");
    expect(res.data?.statusHistory.map((s) => s.status)).toEqual([
      "UPLOADED",
      "QUEUED",
      "ANALYSING",
      "COMPLETED",
    ]);
    expect(res.data?.analysis?.detectedLanguage).toBe("or");
    expect(res.data?.analysis?.originalTranscript).toBe(odiaTranscript);
    expect(res.data?.analysis?.translatedTranscript).toContain("4 elephants");
    expect(res.data?.analysis?.odiaCitizenSummary).toContain("ଶାଳବଣୀ");
    expect(res.data?.analysis?.reportedCount).toBe(4);
    expect(res.data?.analysis?.movementDirection).toBe("North");
    expect(res.data?.analysis?.peopleOrCropsAtRisk).toBe(true);
    expect(res.data?.analysis?.requiresHumanVerification).toBe(true);

    // Original audio preserved untouched
    const savedAudio = await storage.getObjectBytes(res.data!.storedObject.objectKey);
    expect(savedAudio).toEqual(audioBytes);

    // Saved to AIAnalysis table
    const analyses = await analysisStore.listByReportId("rep-odia-1");
    expect(analyses).toHaveLength(1);
    expect(analyses[0]?.requiresHumanVerification).toBe(true);
    expect(analyses[0]?.elephantCount).toBe(4);

    // Notified via existing RealtimeEventBroadcaster
    expect(broadcastNotification).toHaveBeenCalledTimes(1);
    const notif = (broadcastNotification.mock.calls[0] as unknown[])[0] as {
      metadata: { type: string; detectedLanguage: string };
    };
    expect(notif.metadata.type).toBe("AI_VOICE_ANALYSIS_FINISHED");
    expect(notif.metadata.detectedLanguage).toBe("or");
  });

  it("handles English, mixed Odia-English noisy field recordings, and silent/no-speech audio without inventing missing details", async () => {
    const geminiClient = makeMockGeminiClient([
      // 1. English recording (partial info -> nulls for unmentioned fields)
      {
        detectedLanguage: "en",
        speechDetected: true,
        audioQuality: "CLEAR",
        originalTranscript: "Two elephants spotted crossing the highway near Kuldiha gate.",
        translatedTranscript: "Two elephants spotted crossing the highway near Kuldiha gate.",
        englishOperationalSummary: "2 elephants crossing highway near Kuldiha gate.",
        odiaCitizenSummary: "କୁଲଡିହା ଗେଟ୍ ପାଖ ରାଜପଥରେ ୨ଟି ହାତୀ ପାର ହେଉଥିବା ଦେଖାଯାଇଛି।",
        incidentType: "corridor_movement",
        incidentDescription: "Two elephants crossing highway near Kuldiha gate",
        reportedCount: 2,
        locationDescription: "Highway near Kuldiha gate",
        nearbyLandmarks: ["Kuldiha gate", "Highway"],
        movementDirection: null,
        approximateSightingTime: null,
        peopleOrCropsAtRisk: null,
        urgencyIndicators: ["Highway crossing"],
        uncertaintyNotes: ["Movement direction and sighting time not stated"],
        suggestedRiskLevel: "MEDIUM",
        confidence: 0.88,
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // 2. Noisy mixed Odia-English recording
      {
        detectedLanguage: "or-en",
        speechDetected: true,
        audioQuality: "NOISY",
        originalTranscript: "Forest road ରେ elephant ଅଛି... [background wind noise]",
        translatedTranscript: "There is an elephant on the forest road... [unclear due to wind]",
        englishOperationalSummary: "Possible elephant reported on forest road; noisy audio.",
        odiaCitizenSummary: "ଜଙ୍ଗଲ ରାସ୍ତାରେ ହାତୀ ଥିବା ଶୁଣାଯାଉଛି (ଶବ୍ଦ ଅସ୍ପଷ୍ଟ ଅଛି)।",
        incidentType: "elephant_sighting",
        incidentDescription: "Elephant reported near forest road with heavy wind interference",
        reportedCount: null,
        locationDescription: "Forest road",
        nearbyLandmarks: [],
        movementDirection: null,
        approximateSightingTime: null,
        peopleOrCropsAtRisk: null,
        urgencyIndicators: [],
        uncertaintyNotes: [
          "Heavy wind and crowd noise masked count and specific village landmark",
        ],
        suggestedRiskLevel: "UNKNOWN",
        confidence: 0.42,
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // 3. No speech detected
      {
        detectedLanguage: "unknown",
        speechDetected: false,
        audioQuality: "SILENT",
        originalTranscript: null,
        translatedTranscript: null,
        englishOperationalSummary: "No intelligible speech detected in uploaded audio.",
        odiaCitizenSummary: "ଅଡିଓରେ କୌଣସି ସ୍ପଷ୍ଟ କଥା ଶୁଣାଯାଇନାହିଁ।",
        incidentType: "no_incident_reported",
        incidentDescription: null,
        reportedCount: null,
        locationDescription: null,
        nearbyLandmarks: [],
        movementDirection: null,
        approximateSightingTime: null,
        peopleOrCropsAtRisk: null,
        urgencyIndicators: [],
        uncertaintyNotes: ["No speech detected in recording"],
        suggestedRiskLevel: "UNKNOWN",
        confidence: 0,
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });

    const eng = await runtime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: makeValidWavBuffer(1),
      declaredMimeType: "audio/wav",
      originalFilename: "english.wav",
    });
    expect(eng.success).toBe(true);
    expect(eng.data?.analysis?.detectedLanguage).toBe("en");
    expect(eng.data?.analysis?.movementDirection).toBeNull();
    expect(eng.data?.analysis?.approximateSightingTime).toBeNull();

    const noisy = await runtime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: makeValidM4aBuffer(2),
      declaredMimeType: "audio/mp4",
      originalFilename: "noisy-odia-mix.m4a",
    });
    expect(noisy.success).toBe(true);
    expect(noisy.data?.analysis?.detectedLanguage).toBe("or-en");
    expect(noisy.data?.analysis?.audioQuality).toBe("NOISY");
    expect(noisy.data?.analysis?.reportedCount).toBeNull();
    expect(noisy.data?.analysis?.uncertaintyNotes.length).toBeGreaterThan(0);

    const silent = await runtime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: makeValidOggBuffer(3),
      declaredMimeType: "audio/ogg",
      originalFilename: "silent.ogg",
    });
    expect(silent.success).toBe(true);
    expect(silent.data?.analysis?.speechDetected).toBe(false);
    expect(silent.data?.analysis?.originalTranscript).toBeNull();
    expect(silent.data?.analysis?.translatedTranscript).toBeNull();
  });

  it("rejects empty audio, unsupported formats, and client file paths before invoking Gemini", async () => {
    const generateContent = vi.fn();
    const geminiClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY },
      clientFactory: () => ({ models: { generateContent, get: vi.fn() } }),
    });
    const runtime = createAIRuntime({ geminiClient, disableRedis: true });

    const empty = await runtime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: Buffer.alloc(0),
      declaredMimeType: "audio/ogg",
      originalFilename: "empty.ogg",
    });
    expect(empty.success).toBe(false);
    expect(empty.error?.code).toBe("VALIDATION_ERROR");

    const unsupported = await runtime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: Buffer.from("<?xml version='1.0'?><svg></svg>"),
      declaredMimeType: "image/svg+xml",
      originalFilename: "bad.svg",
    });
    expect(unsupported.success).toBe(false);
    expect(unsupported.error?.code).toBe("VALIDATION_ERROR");

    const pathAttempt = await runtime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: makeValidOggBuffer(5),
      declaredMimeType: "audio/ogg",
      originalFilename: "ok.ogg",
      clientFilePathAttempt: "/var/tmp/voice.ogg",
    });
    expect(pathAttempt.success).toBe(false);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("handles Gemini timeouts and 429 quota errors safely without losing audio", async () => {
    const storage = new InMemoryEvidenceStorageAdapter();
    const analysisStore = new InMemoryAIAnalysisStore();

    // 1. Timeout
    const timeoutClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_TIMEOUT_MS: "500", GEMINI_MAX_RETRIES: "0" },
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockRejectedValue(
            Object.assign(new Error("Request timed out"), { name: "AbortError" }),
          ),
          get: vi.fn(),
        },
      }),
    });

    const timeoutRuntime = createAIRuntime({
      geminiClient: timeoutClient,
      analysisStore,
      evidenceStorage: storage,
      disableRedis: true,
    });

    const timeoutRes = await timeoutRuntime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: makeValidOggBuffer(8),
      declaredMimeType: "audio/ogg",
      originalFilename: "timeout.ogg",
      reportId: "rep-timeout-1",
    });
    expect(timeoutRes.success).toBe(false);
    expect(timeoutRes.error?.code).toBe("TIMEOUT");
    expect(timeoutRes.data?.workflowStatus).toBe("FAILED");
    expect(await storage.getObjectBytes(timeoutRes.data!.storedObject.objectKey)).not.toBeNull();

    // 2. Quota / Rate limit (429)
    const quotaClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockRejectedValue(
            new ApiError({ status: 429, message: "Quota exceeded" }),
          ),
          get: vi.fn(),
        },
      }),
    });

    const quotaRuntime = createAIRuntime({
      geminiClient: quotaClient,
      analysisStore,
      evidenceStorage: storage,
      disableRedis: true,
    });

    const quotaRes = await quotaRuntime.sightingVoicePipeline.ingestAndAnalyze({
      bytes: makeValidWavBuffer(9),
      declaredMimeType: "audio/wav",
      originalFilename: "quota.wav",
      reportId: "rep-quota-1",
    });
    expect(quotaRes.success).toBe(false);
    expect(quotaRes.error?.code).toBe("QUOTA_EXCEEDED");
    expect(quotaRes.data?.workflowStatus).toBe("FAILED");
    const failedSaved = await analysisStore.listByReportId("rep-quota-1");
    expect(failedSaved[0]?.status).toBe("FAILED");
  });

  it("supports multipart upload and status polling on /api/v1/ai/sightings/voice", async () => {
    const mockedUser = vi.mocked(getCurrentUser);
    mockedUser.mockResolvedValue({
      id: "cit-voice-99",
      name: "Citizen",
      email: "c99@example.com",
      role: "CITIZEN",
      isActive: true,
    });

    const geminiClient = makeMockGeminiClient([
      {
        detectedLanguage: "or",
        speechDetected: true,
        audioQuality: "CLEAR",
        originalTranscript: "ଗାଁ ପାଖରେ ୨ଟି ହାତୀ ଅଛନ୍ତି।",
        translatedTranscript: "There are 2 elephants near the village.",
        englishOperationalSummary: "2 elephants near village.",
        odiaCitizenSummary: "ଗାଁ ପାଖରେ ୨ଟି ହାତୀ ଅଛନ୍ତି।",
        incidentType: "elephant_sighting",
        incidentDescription: "2 elephants near village",
        reportedCount: 2,
        locationDescription: "Near village",
        nearbyLandmarks: [],
        movementDirection: null,
        approximateSightingTime: null,
        peopleOrCropsAtRisk: null,
        urgencyIndicators: [],
        uncertaintyNotes: [],
        suggestedRiskLevel: "MEDIUM",
        confidence: 0.85,
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });
    setAIRuntimeForTesting(runtime);

    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array(makeValidOggBuffer(42))], "odia.ogg", { type: "audio/ogg" }),
    );
    form.append("mode", "async");
    form.append("reportId", "rep-voice-http-1");

    const uploadRes = await voiceUploadPost(
      new Request("http://localhost:3000/api/v1/ai/sightings/voice", {
        method: "POST",
        body: form,
      }),
    );
    expect(uploadRes.status).toBe(202);
    const uploadJson = (await uploadRes.json()) as {
      data: { evidenceId: string; workflowStatus: string; jobId: string };
    };
    expect(uploadJson.data.workflowStatus).toBe("QUEUED");

    await runtime.worker.drainQueue();

    const statusRes = await voiceStatusGet(
      new Request(
        `http://localhost:3000/api/v1/ai/sightings/voice?evidenceId=${uploadJson.data.evidenceId}`,
      ),
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      data: { workflowStatus: string; analysis: { detectedLanguage: string } };
    };
    expect(statusJson.data.workflowStatus).toBe("COMPLETED");
    expect(statusJson.data.analysis.detectedLanguage).toBe("or");

    setAIRuntimeForTesting(null);
  });
});

