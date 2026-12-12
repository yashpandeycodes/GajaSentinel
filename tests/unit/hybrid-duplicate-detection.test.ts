import zlib from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
  computeImageFingerprints,
  createAIRuntime,
  setAIRuntimeForTesting,
} from "../../lib/ai";
import {
  GeminiClientService,
  type GenAIClientLike,
} from "../../lib/ai/services/gemini-client.service";
import {
  GET as duplicatesGet,
  PATCH as duplicatesPatch,
  POST as duplicatesPost,
} from "../../app/api/v1/ai/duplicates/route";

vi.mock("../../lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

import { getCurrentUser } from "../../lib/auth";

const TEST_KEY = "AIzaTestFakeHybridDupKey123456";

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i]!;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Generates a real valid grayscale 8-bit PNG from a pixel intensity function
 * so resizing a scene exercises real pixel-based perceptual dHash calculation.
 */
function buildScenePng(
  width: number,
  height: number,
  pixelFn: (nx: number, ny: number) => number,
): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (width + 1));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width + 1);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      const val = Math.max(0, Math.min(255, Math.round(pixelFn(x / width, y / height))));
      raw[rowStart + 1 + x] = val;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeMockGemini(jsonPayload: unknown): GeminiClientService {
  return new GeminiClientService({
    envOverrides: { GEMINI_API_KEY: TEST_KEY, GEMINI_MAX_RETRIES: "0" },
    clientFactory: () => ({
      models: {
        generateContent: vi.fn().mockResolvedValue({
          text: JSON.stringify(jsonPayload),
          modelVersion: "gemini-4-hydrogen",
          candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }],
        } as unknown as Awaited<ReturnType<GenAIClientLike["models"]["generateContent"]>>),
        get: vi.fn(),
      },
    }),
  });
}

describe("Hybrid Duplicate Evidence Detection System", () => {
  const elephantSceneA = (nx: number, ny: number) =>
    nx * 180 + Math.sin(ny * Math.PI) * 50 + (nx > 0.4 && ny > 0.3 ? 25 : 0);

  const distinctSceneB = (nx: number, ny: number) =>
    (1 - nx) * 200 + ((Math.floor(ny * 8) % 2) === 0 ? 40 : 0);

  it("detects exact duplicate images and resized perceptual near-duplicate images", async () => {
    const original64 = buildScenePng(64, 64, elephantSceneA);
    const resized32 = buildScenePng(32, 32, elephantSceneA);

    const fpOrig = computeImageFingerprints(original64);
    const fpResized = computeImageFingerprints(resized32);
    expect(fpOrig.perceptualMethod).toBe("dhash64-png");
    expect(fpResized.perceptualMethod).toBe("dhash64-png");
    expect(fpOrig.sha256).not.toBe(fpResized.sha256);

    const runtime = createAIRuntime({
      geminiClient: makeMockGemini({}),
      disableRedis: true,
    });

    // Exact duplicate
    const exactRes = await runtime.duplicateDetection.screenEvidenceHybrid({
      target: {
        evidenceId: "ev-new-exact",
        mediaKind: "image",
        reportId: "rep-2",
        bytesBase64: original64.toString("base64"),
        observedAt: "2026-12-12T07:10:00+05:30",
      },
      candidates: [
        {
          evidenceId: "ev-orig",
          mediaKind: "image",
          reportId: "rep-1",
          sha256: fpOrig.sha256,
          perceptualHash: fpOrig.perceptualHash,
          perceptualMethod: fpOrig.perceptualMethod,
          observedAt: "2026-12-12T07:00:00+05:30",
        },
      ],
      persistResult: true,
      enableGeminiComparison: false,
    });

    expect(exactRes.success).toBe(true);
    expect(exactRes.data?.isPotentialDuplicate).toBe(true);
    expect(exactRes.data?.duplicateType).toBe("EXACT_IMAGE");
    expect(exactRes.data?.similarityScore).toBe(1);
    expect(exactRes.data?.matchingEvidenceIds).toContain("ev-orig");
    expect(exactRes.data?.requiresOfficerReview).toBe(true);
    expect(exactRes.data?.autoRejected).toBe(false);

    // Resized duplicate (different SHA-256, perceptual dHash matches within threshold)
    const resizedRes = await runtime.duplicateDetection.screenEvidenceHybrid({
      target: {
        evidenceId: "ev-new-resized",
        mediaKind: "image",
        reportId: "rep-3",
        bytesBase64: resized32.toString("base64"),
        observedAt: "2026-12-12T07:15:00+05:30",
      },
      candidates: [
        {
          evidenceId: "ev-orig",
          mediaKind: "image",
          reportId: "rep-1",
          sha256: fpOrig.sha256,
          perceptualHash: fpOrig.perceptualHash,
          perceptualMethod: fpOrig.perceptualMethod,
          observedAt: "2026-12-12T07:00:00+05:30",
        },
      ],
      persistResult: true,
      enableGeminiComparison: false,
    });

    expect(resizedRes.success).toBe(true);
    expect(resizedRes.data?.isPotentialDuplicate).toBe(true);
    expect(resizedRes.data?.duplicateType).toBe("NEAR_DUPLICATE_IMAGE");
    expect(resizedRes.data?.similarityScore).toBeGreaterThanOrEqual(0.84);
  });

  it("does not treat different images of the same elephant or similar images at different times as duplicate evidence", async () => {
    const angle1 = buildScenePng(48, 48, elephantSceneA);
    const angle2 = buildScenePng(48, 48, distinctSceneB);
    const fp1 = computeImageFingerprints(angle1);
    const fp2 = computeImageFingerprints(angle2);

    const runtime = createAIRuntime({
      geminiClient: makeMockGemini({}),
      disableRedis: true,
    });

    // Different angle/time (5 hours apart, distant GPS) -> NONE
    const differentTimeRes = await runtime.duplicateDetection.screenEvidenceHybrid({
      target: {
        evidenceId: "ev-angle-2",
        mediaKind: "image",
        reportId: "rep-ang-2",
        reporterUserId: "cit-2",
        sha256: fp2.sha256,
        perceptualHash: fp2.perceptualHash,
        perceptualMethod: fp2.perceptualMethod,
        latitude: 21.89,
        longitude: 86.39,
        observedAt: "2026-12-12T12:30:00+05:30",
      },
      candidates: [
        {
          evidenceId: "ev-angle-1",
          mediaKind: "image",
          reportId: "rep-ang-1",
          reporterUserId: "cit-1",
          sha256: fp1.sha256,
          perceptualHash: fp1.perceptualHash,
          perceptualMethod: fp1.perceptualMethod,
          latitude: 21.842,
          longitude: 86.318,
          observedAt: "2026-12-12T07:00:00+05:30",
        },
      ],
      persistResult: true,
      enableGeminiComparison: false,
    });

    expect(differentTimeRes.data?.isPotentialDuplicate).toBe(false);
    expect(differentTimeRes.data?.duplicateType).toBe("NONE");
    expect(differentTimeRes.data?.matchingEvidenceIds).toHaveLength(0);
  });

  it("flags reused old photographs and handles same incident reported by different citizens without auto-merging", async () => {
    const photo = buildScenePng(48, 48, elephantSceneA);
    const otherPhoto = buildScenePng(48, 48, distinctSceneB);
    const fpA = computeImageFingerprints(photo);
    const fpB = computeImageFingerprints(otherPhoto);

    const runtime = createAIRuntime({
      geminiClient: makeMockGemini({}),
      disableRedis: true,
    });

    // 1. Reused old photograph (>24 hours older)
    const reusedRes = await runtime.duplicateDetection.screenEvidenceHybrid({
      target: {
        evidenceId: "ev-reused",
        mediaKind: "image",
        reportId: "rep-new",
        sha256: fpA.sha256,
        perceptualHash: fpA.perceptualHash,
        perceptualMethod: fpA.perceptualMethod,
        observedAt: "2026-12-12T07:00:00+05:30",
      },
      candidates: [
        {
          evidenceId: "ev-old-month",
          mediaKind: "image",
          reportId: "rep-old",
          sha256: fpA.sha256,
          perceptualHash: fpA.perceptualHash,
          perceptualMethod: fpA.perceptualMethod,
          observedAt: "2026-12-01T07:00:00+05:30",
        },
      ],
      persistResult: true,
      enableGeminiComparison: false,
    });

    expect(reusedRes.data?.isPotentialDuplicate).toBe(true);
    expect(reusedRes.data?.duplicateType).toBe("REUSED_OLD_PHOTOGRAPH");
    expect(reusedRes.data?.timeDifference).toBeGreaterThanOrEqual(86_400);

    // 2. Same incident reported by different citizens with distinct photographs
    const multiCitizenRes = await runtime.duplicateDetection.screenEvidenceHybrid({
      target: {
        evidenceId: "ev-cit-2",
        mediaKind: "image",
        reportId: "rep-cit-2",
        incidentId: "inc-shared-1",
        reporterUserId: "citizen-2",
        sha256: fpB.sha256,
        perceptualHash: fpB.perceptualHash,
        perceptualMethod: fpB.perceptualMethod,
        latitude: 21.8425,
        longitude: 86.3185,
        observedAt: "2026-12-12T07:10:00+05:30",
      },
      candidates: [
        {
          evidenceId: "ev-cit-1",
          mediaKind: "image",
          reportId: "rep-cit-1",
          incidentId: "inc-shared-1",
          reporterUserId: "citizen-1",
          sha256: fpA.sha256,
          perceptualHash: fpA.perceptualHash,
          perceptualMethod: fpA.perceptualMethod,
          latitude: 21.842,
          longitude: 86.318,
          observedAt: "2026-12-12T07:05:00+05:30",
        },
      ],
      persistResult: true,
      enableGeminiComparison: false,
    });

    expect(multiCitizenRes.data?.duplicateType).toBe("METADATA_PROXIMITY_SUBMISSION");
    expect(multiCitizenRes.data?.isPotentialDuplicate).toBe(false);
    expect(multiCitizenRes.data?.requiresOfficerReview).toBe(true);
    expect(multiCitizenRes.data?.autoRejected).toBe(false);
    expect(multiCitizenRes.data?.geographicDistance).toBeLessThan(200);
    expect(multiCitizenRes.data?.explanation).toContain("possible corroboration");
  });

  it("screens audio by file hash without conflating similar speech transcripts, and supports inconclusive Gemini supporting check + officer review API", async () => {
    const runtime = createAIRuntime({
      geminiClient: makeMockGemini({
        visuallyConsistentScene: true,
        samePhotographLikely: true,
        reasoning: "Identical foreground fence post and dusk lighting.",
        supportingOnly: true,
      }),
      disableRedis: true,
    });

    // Different audio hashes with similar transcript -> NOT duplicate
    const audioDiff = await runtime.duplicateDetection.screenEvidenceHybrid({
      target: {
        evidenceId: "aud-2",
        mediaKind: "audio",
        sha256: "bbbb".repeat(16),
        audioFingerprint: "0000000000000000",
        audioTranscript: "Two elephants near Salbari",
      },
      candidates: [
        {
          evidenceId: "aud-1",
          mediaKind: "audio",
          sha256: "aaaa".repeat(16),
          audioFingerprint: "ffffffffffffffff",
          audioTranscript: "Two elephants near Salbari",
        },
      ],
      persistResult: false,
      enableGeminiComparison: false,
    });
    expect(audioDiff.data?.isPotentialDuplicate).toBe(false);

    // Inconclusive perceptual hash (Hamming distance 12 -> between 11 and 18) triggers Gemini supporting check
    const incRes = await runtime.duplicateDetection.screenEvidenceHybrid({
      target: {
        evidenceId: "ev-inc-2",
        mediaKind: "image",
        reportId: "rep-inc-2",
        sha256: "dddd".repeat(16),
        perceptualHash: "0000000000000fff", // 12 bits set vs 0000...0000
        perceptualMethod: "dhash64-png",
        visualContextSummary: "Elephant near wooden fence post at dusk",
      },
      candidates: [
        {
          evidenceId: "ev-inc-1",
          mediaKind: "image",
          reportId: "rep-inc-1",
          sha256: "cccc".repeat(16),
          perceptualHash: "0000000000000000",
          perceptualMethod: "dhash64-png",
          visualContextSummary: "Elephant near wooden fence post at dusk",
        },
      ],
      persistResult: true,
      enableGeminiComparison: true,
    });

    expect(incRes.data?.duplicateType).toBe("INCONCLUSIVE_SIMILARITY");
    expect(incRes.data?.geminiSupportingComparison?.invoked).toBe(true);
    expect(incRes.data?.geminiSupportingComparison?.supportingOnly).toBe(true);
    expect(incRes.data?.autoRejected).toBe(false);

    // Officer review via /api/v1/ai/duplicates GET + PATCH
    setAIRuntimeForTesting(runtime);
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "off-dup-1",
      name: "DFO",
      email: "dfo@example.com",
      role: "OFFICER",
      isActive: true,
    });

    const getRes = await duplicatesGet(
      new Request(
        `http://localhost:3000/api/v1/ai/duplicates?screeningId=${incRes.data!.screeningId}`,
      ),
    );
    expect(getRes.status).toBe(200);

    const patchRes = await duplicatesPatch(
      new Request("http://localhost:3000/api/v1/ai/duplicates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screeningId: incRes.data!.screeningId,
          decision: "LEGITIMATE_INDEPENDENT_OBSERVATION",
          reviewNotes: "Verified distinct angles of same herd.",
        }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as {
      data: { reviewStatus: string; reviewedByOfficerId: string };
    };
    expect(patchJson.data.reviewStatus).toBe("LEGITIMATE_INDEPENDENT_OBSERVATION");
    expect(patchJson.data.reviewedByOfficerId).toBe("off-dup-1");

    const postRes = await duplicatesPost(
      new Request("http://localhost:3000/api/v1/ai/duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: { evidenceId: "ev-http-1", mediaKind: "image" },
          candidates: [],
        }),
      }),
    );
    expect(postRes.status).toBe(200);

    setAIRuntimeForTesting(null);
  });
});
