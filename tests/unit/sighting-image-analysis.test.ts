import { describe, expect, it, vi } from "vitest";
import {
  createAIRuntime,
  InMemoryAIAnalysisStore,
  InMemoryEvidenceHashStore,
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
  GET as imageStatusGet,
  POST as imageUploadPost,
} from "../../app/api/v1/ai/sightings/image/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeMultimodalKey123456";

function makeValidPngBuffer(seed = 1): Buffer {
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.from("0000000d49484452", "hex");
  const body = Buffer.alloc(128, seed);
  const iend = Buffer.from("0000000049454e44ae426082", "hex");
  return Buffer.concat([header, ihdr, body, iend]);
}

function makeValidJpegBuffer(seed = 2): Buffer {
  const soi = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const body = Buffer.alloc(128, seed);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, body, eoi]);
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

describe("Multimodal Elephant Sighting Image Analysis System", () => {
  it("handles a clear elephant image, transitions workflow, preserves image, persists AIAnalysis, and emits Socket.IO notification", async () => {
    const storage = new InMemoryEvidenceStorageAdapter();
    const hashStore = new InMemoryEvidenceHashStore();
    const analysisStore = new InMemoryAIAnalysisStore();
    const broadcastNotification = vi.fn(async () => {});
    const notifier = new SocketBroadcasterAnalysisNotifier({
      broadcastNotification,
    } as unknown as RealtimeEventBroadcaster);

    const geminiClient = makeMockGeminiClient([
      {
        possibleElephantPresent: true,
        visibleCountEstimate: {
          approximate: 3,
          min: 2,
          max: 4,
          multipleElephantsVisible: true,
          note: "Three elephants visible near crop boundary.",
        },
        imageQuality: {
          isBlurry: false,
          isDark: false,
          insufficientEvidence: false,
          qualityRating: "CLEAR",
          notes: ["Daylight frame"],
        },
        evidenceConfidence: {
          level: "HIGH",
          visualBasis: "Full trunks, ears, and body outlines visible.",
          calibrationNote: "Qualitative visual confidence only; not calibrated probability.",
          isCalibratedProbability: false,
        },
        observations: {
          environmentalDetails: ["Paddy field edge", "Forest tree line"],
          elephantIndicators: ["Three elephant silhouettes"],
          notes: [],
        },
        visibleHumanPresence: {
          detected: false,
          details: "No humans visible.",
        },
        uncertaintyNotes: ["Slight foliage occlusion on rightmost individual"],
        suggestedRiskLevel: "HIGH",
        summary: "Three elephants possibly visible near paddy edge.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      analysisStore,
      evidenceStorage: storage,
      evidenceHashStore: hashStore,
      evidenceNotifier: notifier,
      disableRedis: true,
    });

    const result = await runtime.sightingImagePipeline.ingestAndAnalyze(
      {
        bytes: makeValidPngBuffer(11),
        declaredMimeType: "image/png",
        originalFilename: "salbari-herd.png",
        reportId: "rep-clear-1",
        divisionId: "div-similipal",
      },
      { actorUserId: "cit-1", actorRole: "CITIZEN" },
    );

    expect(result.success).toBe(true);
    expect(result.status).toBe("REQUIRES_REVIEW");
    expect(result.data?.workflowStatus).toBe("COMPLETED");
    expect(result.data?.statusHistory.map((s) => s.status)).toEqual([
      "UPLOADED",
      "QUEUED",
      "ANALYSING",
      "COMPLETED",
    ]);
    expect(result.data?.analysis?.possibleElephantPresent).toBe(true);
    expect(result.data?.analysis?.evidenceConfidence.isCalibratedProbability).toBe(false);
    expect(result.data?.analysis?.requiresHumanVerification).toBe(true);

    // Original image preserved in storage
    const storedBytes = await storage.getImageBytes(result.data!.storedObject.objectKey);
    expect(storedBytes).toEqual(makeValidPngBuffer(11));

    // AIAnalysis persisted with model and hash metadata
    const savedAnalyses = await analysisStore.listByReportId("rep-clear-1");
    expect(savedAnalyses).toHaveLength(1);
    expect(savedAnalyses[0]?.modelName).toBe("gemini-4-hydrogen");
    expect(savedAnalyses[0]?.requiresHumanVerification).toBe(true);

    // Socket.IO notification emitted via existing RealtimeEventBroadcaster interface
    expect(broadcastNotification).toHaveBeenCalledTimes(1);
    const notifArg = (broadcastNotification.mock.calls[0] as unknown[])[0] as {
      divisionId: string;
      metadata: { workflowStatus: string; possibleElephantPresent: boolean };
    };
    expect(notifArg.divisionId).toBe("div-similipal");
    expect(notifArg.metadata.workflowStatus).toBe("COMPLETED");
    expect(notifArg.metadata.possibleElephantPresent).toBe(true);
  });

  it("handles blurry/dark images and non-elephant images conservatively", async () => {
    const geminiClient = makeMockGeminiClient([
      // Blurry & dark
      {
        possibleElephantPresent: true,
        visibleCountEstimate: {
          approximate: null,
          min: 1,
          max: 2,
          multipleElephantsVisible: false,
          note: "Blurred dark shape; count uncertain.",
        },
        imageQuality: {
          isBlurry: true,
          isDark: true,
          insufficientEvidence: true,
          qualityRating: "POOR",
          notes: ["Heavy motion blur", "Low nighttime illumination"],
        },
        evidenceConfidence: {
          level: "LOW",
          visualBasis: "Low-light blurred silhouette only.",
          calibrationNote: "Not a calibrated probability; manual corroboration needed.",
          isCalibratedProbability: false,
        },
        observations: {
          environmentalDetails: ["Dark road shoulder"],
          elephantIndicators: ["Possible large mammal silhouette"],
          notes: ["Motion blur prevents clear anatomical confirmation"],
        },
        visibleHumanPresence: {
          detected: false,
          details: "None visible.",
        },
        uncertaintyNotes: ["Severe motion blur and darkness"],
        suggestedRiskLevel: "UNKNOWN",
        summary: "Insufficient low-light blurry evidence; requires human review.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
      // Non-elephant image with human presence
      {
        possibleElephantPresent: false,
        visibleCountEstimate: {
          approximate: 0,
          min: 0,
          max: 0,
          multipleElephantsVisible: false,
          note: "No elephants visible in photograph.",
        },
        imageQuality: {
          isBlurry: false,
          isDark: false,
          insufficientEvidence: false,
          qualityRating: "CLEAR",
          notes: ["Clear daytime frame"],
        },
        evidenceConfidence: {
          level: "HIGH",
          visualBasis: "Clear visibility showing cattle and two people, no elephants.",
          calibrationNote: "Qualitative visual confidence only.",
          isCalibratedProbability: false,
        },
        observations: {
          environmentalDetails: ["Village track", "Agricultural field"],
          elephantIndicators: [],
          notes: ["Domestic livestock visible"],
        },
        visibleHumanPresence: {
          detected: true,
          details: "Two people visible walking on village track.",
        },
        uncertaintyNotes: ["Elephants could be outside frame"],
        suggestedRiskLevel: "LOW",
        summary: "No elephant visibly present in frame; human presence detected.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });

    const blurryRes = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: makeValidJpegBuffer(21),
      declaredMimeType: "image/jpeg",
      originalFilename: "blurry.jpg",
    });
    expect(blurryRes.success).toBe(true);
    expect(blurryRes.data?.analysis?.imageQuality.isBlurry).toBe(true);
    expect(blurryRes.data?.analysis?.imageQuality.isDark).toBe(true);
    expect(blurryRes.data?.analysis?.imageQuality.insufficientEvidence).toBe(true);
    expect(blurryRes.data?.analysis?.evidenceConfidence.level).toBe("LOW");

    const nonElephantRes = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: makeValidJpegBuffer(22),
      declaredMimeType: "image/jpeg",
      originalFilename: "road.jpg",
    });
    expect(nonElephantRes.success).toBe(true);
    expect(nonElephantRes.data?.analysis?.possibleElephantPresent).toBe(false);
    expect(nonElephantRes.data?.analysis?.visibleCountEstimate.approximate).toBe(0);
    expect(nonElephantRes.data?.analysis?.visibleHumanPresence.detected).toBe(true);
  });

  it("screens and flags exact duplicate images", async () => {
    const hashStore = new InMemoryEvidenceHashStore();
    const geminiClient = makeMockGeminiClient([
      {
        possibleElephantPresent: true,
        visibleCountEstimate: {
          approximate: 1,
          min: 1,
          max: 1,
          multipleElephantsVisible: false,
          note: "Single elephant visible.",
        },
        imageQuality: {
          isBlurry: false,
          isDark: false,
          insufficientEvidence: false,
          qualityRating: "CLEAR",
          notes: ["Clear"],
        },
        evidenceConfidence: {
          level: "MEDIUM",
          visualBasis: "Clear flank.",
          calibrationNote: "Not calibrated probability.",
          isCalibratedProbability: false,
        },
        observations: {
          environmentalDetails: ["Forest trail"],
          elephantIndicators: ["Tusk visible"],
          notes: [],
        },
        visibleHumanPresence: { detected: false, details: "None" },
        uncertaintyNotes: ["Cannot infer identity from image"],
        suggestedRiskLevel: "MEDIUM",
        summary: "Single elephant visible.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({
      geminiClient,
      evidenceHashStore: hashStore,
      disableRedis: true,
    });

    const imageBytes = makeValidPngBuffer(77);
    const first = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: imageBytes,
      declaredMimeType: "image/png",
      originalFilename: "first.png",
      reportId: "rep-1",
    });
    expect(first.data?.duplicateScreening.exactDuplicateDetected).toBe(false);

    const second = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: imageBytes,
      declaredMimeType: "image/png",
      originalFilename: "reupload.png",
      reportId: "rep-2",
    });
    expect(second.data?.duplicateScreening.exactDuplicateDetected).toBe(true);
    expect(second.data?.duplicateScreening.candidates).toHaveLength(1);
    expect(second.data?.duplicateScreening.candidates[0]?.matchType).toBe("EXACT");
    expect(second.data?.duplicateScreening.candidates[0]?.reportId).toBe("rep-1");
  });

  it("rejects corrupted images, unsupported formats, and client file paths before calling Gemini", async () => {
    const generateContent = vi.fn();
    const geminiClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: TEST_KEY },
      clientFactory: () => ({ models: { generateContent, get: vi.fn() } }),
    });
    const runtime = createAIRuntime({ geminiClient, disableRedis: true });

    const corrupted = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: Buffer.from("not-a-valid-png-file"),
      declaredMimeType: "image/png",
      originalFilename: "corrupt.png",
    });
    expect(corrupted.success).toBe(false);
    expect(corrupted.error?.code).toBe("VALIDATION_ERROR");

    const unsupported = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: Buffer.from("%PDF-1.4 fake pdf"),
      declaredMimeType: "application/pdf",
      originalFilename: "doc.pdf",
    });
    expect(unsupported.success).toBe(false);
    expect(unsupported.error?.code).toBe("VALIDATION_ERROR");

    const clientPath = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: makeValidPngBuffer(9),
      declaredMimeType: "image/png",
      originalFilename: "ok.png",
      clientFilePathAttempt: "C:\\Users\\citizen\\secret.png",
    });
    expect(clientPath.success).toBe(false);
    expect(clientPath.error?.code).toBe("VALIDATION_ERROR");
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("handles Gemini unavailability gracefully without blocking report upload or losing image/hashes", async () => {
    const storage = new InMemoryEvidenceStorageAdapter();
    const analysisStore = new InMemoryAIAnalysisStore();
    const geminiClient = new GeminiClientService({
      envOverrides: { GEMINI_API_KEY: "" }, // Gemini unconfigured/unavailable
    });

    const runtime = createAIRuntime({
      geminiClient,
      analysisStore,
      evidenceStorage: storage,
      disableRedis: true,
    });

    const res = await runtime.sightingImagePipeline.ingestAndAnalyze({
      bytes: makeValidPngBuffer(33),
      declaredMimeType: "image/png",
      originalFilename: "night.png",
      reportId: "rep-unavail-1",
    });

    expect(res.success).toBe(false);
    expect(res.status).toBe("FAILED");
    expect(res.error?.code).toBe("GEMINI_NOT_CONFIGURED");
    expect(res.data?.workflowStatus).toBe("FAILED");
    expect(res.data?.duplicateScreening.sha256).toHaveLength(64);
    expect(await storage.getImageBytes(res.data!.storedObject.objectKey)).not.toBeNull();

    const saved = await analysisStore.listByReportId("rep-unavail-1");
    expect(saved).toHaveLength(1);
    expect(saved[0]?.status).toBe("FAILED");
    expect(saved[0]?.requiresHumanVerification).toBe(true);
  });

  it("supports multipart/form-data upload and status retrieval on /api/v1/ai/sightings/image", async () => {
    const mockedUser = vi.mocked(getCurrentUser);
    mockedUser.mockResolvedValue({
      id: "cit-42",
      name: "Villager",
      email: "v@example.com",
      role: "CITIZEN",
      isActive: true,
    });

    const geminiClient = makeMockGeminiClient([
      {
        possibleElephantPresent: true,
        visibleCountEstimate: {
          approximate: 2,
          min: 2,
          max: 2,
          multipleElephantsVisible: true,
          note: "Two elephants visible.",
        },
        imageQuality: {
          isBlurry: false,
          isDark: false,
          insufficientEvidence: false,
          qualityRating: "CLEAR",
          notes: ["Clear"],
        },
        evidenceConfidence: {
          level: "MEDIUM",
          visualBasis: "Two elephants on forest edge.",
          calibrationNote: "Not calibrated probability.",
          isCalibratedProbability: false,
        },
        observations: {
          environmentalDetails: ["Forest edge"],
          elephantIndicators: ["Two silhouettes"],
          notes: [],
        },
        visibleHumanPresence: { detected: false, details: "None" },
        uncertaintyNotes: ["Distant framing"],
        suggestedRiskLevel: "MEDIUM",
        summary: "Two elephants visible.",
        requiresHumanVerification: true,
        advisoryOnly: true,
      },
    ]);

    const runtime = createAIRuntime({ geminiClient, disableRedis: true });
    setAIRuntimeForTesting(runtime);

    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array(makeValidPngBuffer(55))], "elephant.png", { type: "image/png" }),
    );
    form.append("mode", "async");
    form.append("reportId", "rep-http-1");

    const uploadRes = await imageUploadPost(
      new Request("http://localhost:3000/api/v1/ai/sightings/image", {
        method: "POST",
        body: form,
      }),
    );
    expect(uploadRes.status).toBe(202);
    const uploadJson = (await uploadRes.json()) as {
      success: boolean;
      status: string;
      data: { evidenceId: string; workflowStatus: string; jobId: string };
    };
    expect(uploadJson.success).toBe(true);
    expect(uploadJson.data.workflowStatus).toBe("QUEUED");
    expect(uploadJson.data.jobId).toBeTruthy();

    await runtime.worker.drainQueue();

    const statusRes = await imageStatusGet(
      new Request(
        `http://localhost:3000/api/v1/ai/sightings/image?evidenceId=${uploadJson.data.evidenceId}`,
      ),
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      data: { workflowStatus: string; analysis: { possibleElephantPresent: boolean } };
    };
    expect(statusJson.data.workflowStatus).toBe("COMPLETED");
    expect(statusJson.data.analysis.possibleElephantPresent).toBe(true);

    setAIRuntimeForTesting(null);
  });
});

