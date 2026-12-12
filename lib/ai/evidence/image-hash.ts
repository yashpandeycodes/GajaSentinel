import crypto from "node:crypto";
import zlib from "node:zlib";
import type Redis from "ioredis";
import { normalizeKeyPrefix } from "@/src/redis/redis-keys";
import type { RedisManager } from "@/src/redis/redis-manager";

export const DUPLICATE_THRESHOLDS = {
  /** Exact cryptographic SHA-256 match */
  EXACT_SIMILARITY: 1.0,
  /** 64-bit perceptual dHash Hamming distance <= 10 indicates resized/compressed near-duplicate */
  IMAGE_NEAR_DUPLICATE_MAX_HAMMING: 10,
  /** 64-bit perceptual dHash Hamming distance 11..18 is inconclusive and eligible for Gemini visual context check */
  IMAGE_INCONCLUSIVE_MAX_HAMMING: 18,
  /** 64-bit SimHash fallback Hamming distance <= 8 */
  SIMHASH_MAX_HAMMING: 8,
  /** 64-bit audio structural fingerprint Hamming distance <= 6 */
  AUDIO_NEAR_DUPLICATE_MAX_HAMMING: 6,
  /** Time gap >= 24h between sightings with matching photo flags reused old photograph */
  REUSED_PHOTO_MIN_AGE_SECONDS: 86_400,
  /** Spatial-temporal window for metadata-based submission proximity */
  METADATA_MAX_DISTANCE_METERS: 2_500,
  METADATA_MAX_TIME_DIFF_SECONDS: 7_200,
} as const;

export interface ImageHashFingerprint {
  sha256: string;
  perceptualHash: string;
  perceptualMethod: "dhash64-png" | "simhash64";
  nearDuplicateHash: string;
  byteLength: number;
}

export interface AudioHashFingerprint {
  sha256: string;
  audioFingerprint: string;
  byteLength: number;
}

export interface StoredImageEvidenceHash {
  evidenceId: string;
  mediaKind?: "image" | "audio";
  reportId?: string;
  incidentId?: string;
  reporterUserId?: string;
  sha256: string;
  perceptualHash?: string;
  perceptualMethod?: "dhash64-png" | "simhash64";
  nearDuplicateHash: string;
  latitude?: number;
  longitude?: number;
  observedAt?: string;
  uploadedAt?: string;
  visualContextSummary?: string;
  objectKey?: string;
  createdAt: string;
}

export interface ImageDuplicateCandidate {
  evidenceId: string;
  reportId?: string;
  incidentId?: string;
  matchType: "EXACT" | "NEAR_DUPLICATE";
  hammingDistance: number;
  similarityScore: number;
  createdAt: string;
}

export interface ImageDuplicateScreeningResult {
  sha256: string;
  perceptualHash: string;
  perceptualMethod: "dhash64-png" | "simhash64";
  nearDuplicateHash: string;
  exactDuplicateDetected: boolean;
  nearDuplicateDetected: boolean;
  candidates: ImageDuplicateCandidate[];
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes non-interlaced 8-bit PNG images in pure Node (`node:zlib`) into an 8-bit grayscale grid
 * so resized or re-compressed PNGs share a genuine pixel-based 64-bit dHash.
 */
function tryDecodePngGrayscale(
  bytes: Buffer,
): { width: number; height: number; gray: Uint8Array } | null {
  if (bytes.length < 33) return null;
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return null;
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const chunkType = bytes.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    if (chunkType === "IHDR" && length >= 13) {
      width = bytes.readUInt32BE(dataStart);
      height = bytes.readUInt32BE(dataStart + 4);
      bitDepth = bytes[dataStart + 8] ?? 0;
      colorType = bytes[dataStart + 9] ?? 0;
      interlace = bytes[dataStart + 12] ?? 0;
    } else if (chunkType === "IDAT") {
      idatChunks.push(bytes.subarray(dataStart, dataEnd));
    } else if (chunkType === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (
    width < 9 ||
    height < 8 ||
    width > 4096 ||
    height > 4096 ||
    bitDepth !== 8 ||
    interlace !== 0 ||
    idatChunks.length === 0
  ) {
    return null;
  }

  const bpp =
    colorType === 0
      ? 1
      : colorType === 2
        ? 3
        : colorType === 4
          ? 2
          : colorType === 6
            ? 4
            : 0;
  if (bpp === 0) return null;

  let raw: Buffer;
  try {
    raw = zlib.inflateSync(Buffer.concat(idatChunks));
  } catch {
    return null;
  }

  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) return null;

  const pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;

    for (let x = 0; x < stride; x += 1) {
      const val = raw[rowIn + x] ?? 0;
      const a = x >= bpp ? pixels[rowOut + x - bpp]! : 0;
      const b = y > 0 ? pixels[rowOut - stride + x]! : 0;
      const c = y > 0 && x >= bpp ? pixels[rowOut - stride + x - bpp]! : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      pixels[rowOut + x] = recon;
    }
  }

  const gray = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const idx = i * bpp;
    if (bpp === 1 || bpp === 2) {
      gray[i] = pixels[idx] ?? 0;
    } else {
      const r = pixels[idx] ?? 0;
      const g = pixels[idx + 1] ?? 0;
      const bl = pixels[idx + 2] ?? 0;
      gray[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * bl);
    }
  }

  return { width, height, gray };
}

/**
 * Computes a 64-bit difference hash (dHash) over a 9x8 downsampled luminance grid.
 * Resistant to image resizing and minor compression artifacts.
 */
export function computePerceptualDHash64(img: {
  width: number;
  height: number;
  gray: Uint8Array;
}): string {
  const cols = 9;
  const rows = 8;
  const sampled = new Float64Array(cols * rows);

  for (let r = 0; r < rows; r += 1) {
    const y0 = Math.floor((r * img.height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * img.height) / rows));
    for (let c = 0; c < cols; c += 1) {
      const x0 = Math.floor((c * img.width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * img.width) / cols));
      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          sum += img.gray[y * img.width + x] ?? 0;
          count += 1;
        }
      }
      sampled[r * cols + c] = count > 0 ? sum / count : 0;
    }
  }

  let high = 0;
  let low = 0;
  let bit = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      const left = sampled[r * cols + c] ?? 0;
      const right = sampled[r * cols + c + 1] ?? 0;
      if (left > right) {
        if (bit < 32) low |= 1 << bit;
        else high |= 1 << (bit - 32);
      }
      bit += 1;
    }
  }

  return (
    (high >>> 0).toString(16).padStart(8, "0") +
    (low >>> 0).toString(16).padStart(8, "0")
  );
}

/**
 * Computes a deterministic 64-bit SimHash over sliding 16-byte payload shingles.
 */
function computeSimHash64(bytes: Buffer): string {
  const weights = new Int32Array(64);
  const start = bytes.length > 128 ? 64 : 0;
  const windowSize = 16;
  const step = Math.max(1, Math.floor((bytes.length - start) / 256));

  if (bytes.length - start < windowSize) {
    const digest = crypto.createHash("sha256").update(bytes).digest();
    return digest.subarray(0, 8).toString("hex");
  }

  for (let i = start; i <= bytes.length - windowSize; i += step) {
    const shingle = bytes.subarray(i, i + windowSize);
    const digest = crypto.createHash("md5").update(shingle).digest();
    for (let bit = 0; bit < 64; bit += 1) {
      const byteVal = digest[Math.floor(bit / 8)] ?? 0;
      const isSet = (byteVal >> (bit % 8)) & 1;
      weights[bit] += isSet ? 1 : -1;
    }
  }

  let high = 0;
  let low = 0;
  for (let bit = 0; bit < 32; bit += 1) {
    if (weights[bit] > 0) low |= 1 << bit;
    if (weights[bit + 32] > 0) high |= 1 << bit;
  }

  return (
    (high >>> 0).toString(16).padStart(8, "0") +
    (low >>> 0).toString(16).padStart(8, "0")
  );
}

export function computeImageFingerprints(bytes: Buffer): ImageHashFingerprint {
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const nearDuplicateHash = computeSimHash64(bytes);
  const decodedPng = tryDecodePngGrayscale(bytes);

  if (decodedPng) {
    const perceptualHash = computePerceptualDHash64(decodedPng);
    return {
      sha256,
      perceptualHash,
      perceptualMethod: "dhash64-png",
      nearDuplicateHash,
      byteLength: bytes.length,
    };
  }

  return {
    sha256,
    perceptualHash: nearDuplicateHash,
    perceptualMethod: "simhash64",
    nearDuplicateHash,
    byteLength: bytes.length,
  };
}

export function computeAudioFingerprints(bytes: Buffer): AudioHashFingerprint {
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const audioFingerprint = computeSimHash64(bytes);
  return {
    sha256,
    audioFingerprint,
    byteLength: bytes.length,
  };
}

export function computeHexHammingDistance(hexA: string, hexB: string): number {
  if (hexA.length !== hexB.length) return 64;
  let distance = 0;
  for (let i = 0; i < hexA.length; i += 2) {
    const a = Number.parseInt(hexA.slice(i, i + 2), 16);
    const b = Number.parseInt(hexB.slice(i, i + 2), 16);
    let xor = (a ^ b) & 0xff;
    while (xor > 0) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

export interface EvidenceHashStorePort {
  saveHash(record: StoredImageEvidenceHash): Promise<void>;
  listAll(mediaKind?: "image" | "audio"): Promise<StoredImageEvidenceHash[]>;
  findMatches(
    fingerprint: ImageHashFingerprint,
    options?: { excludeEvidenceId?: string; maxHammingDistance?: number },
  ): Promise<ImageDuplicateCandidate[]>;
}

export class InMemoryEvidenceHashStore implements EvidenceHashStorePort {
  private readonly records: StoredImageEvidenceHash[] = [];

  async saveHash(record: StoredImageEvidenceHash): Promise<void> {
    this.records.push(structuredClone(record));
    if (this.records.length > 5000) {
      this.records.shift();
    }
  }

  async listAll(mediaKind?: "image" | "audio"): Promise<StoredImageEvidenceHash[]> {
    return this.records
      .filter((r) => !mediaKind || (r.mediaKind ?? "image") === mediaKind)
      .map((r) => structuredClone(r));
  }

  async findMatches(
    fingerprint: ImageHashFingerprint,
    options?: { excludeEvidenceId?: string; maxHammingDistance?: number },
  ): Promise<ImageDuplicateCandidate[]> {
    const maxHamming =
      options?.maxHammingDistance ??
      (fingerprint.perceptualMethod === "dhash64-png"
        ? DUPLICATE_THRESHOLDS.IMAGE_NEAR_DUPLICATE_MAX_HAMMING
        : DUPLICATE_THRESHOLDS.SIMHASH_MAX_HAMMING);
    const candidates: ImageDuplicateCandidate[] = [];

    for (const rec of this.records) {
      if ((rec.mediaKind ?? "image") !== "image") continue;
      if (options?.excludeEvidenceId && rec.evidenceId === options.excludeEvidenceId) {
        continue;
      }

      if (rec.sha256 === fingerprint.sha256) {
        candidates.push({
          evidenceId: rec.evidenceId,
          reportId: rec.reportId,
          incidentId: rec.incidentId,
          matchType: "EXACT",
          hammingDistance: 0,
          similarityScore: 1,
          createdAt: rec.createdAt,
        });
        continue;
      }

      const comparePerceptual =
        fingerprint.perceptualMethod === "dhash64-png" &&
        rec.perceptualMethod === "dhash64-png" &&
        rec.perceptualHash;

      const hashA = comparePerceptual
        ? rec.perceptualHash!
        : rec.nearDuplicateHash;
      const hashB = comparePerceptual
        ? fingerprint.perceptualHash
        : fingerprint.nearDuplicateHash;

      const dist = computeHexHammingDistance(hashA, hashB);
      if (dist <= maxHamming) {
        candidates.push({
          evidenceId: rec.evidenceId,
          reportId: rec.reportId,
          incidentId: rec.incidentId,
          matchType: "NEAR_DUPLICATE",
          hammingDistance: dist,
          similarityScore: Number(((64 - dist) / 64).toFixed(3)),
          createdAt: rec.createdAt,
        });
      }
    }

    return candidates.sort((a, b) => a.hammingDistance - b.hammingDistance);
  }
}

export class RedisEvidenceHashStore implements EvidenceHashStorePort {
  private readonly prefix: string;
  private readonly fallback: InMemoryEvidenceHashStore;
  private readonly redisManager?: RedisManager;
  private readonly redisClient?: Redis;

  constructor(options: {
    redisManager?: RedisManager;
    redisClient?: Redis;
    keyPrefix?: string;
    fallback?: InMemoryEvidenceHashStore;
  } = {}) {
    this.redisManager = options.redisManager;
    this.redisClient = options.redisClient;
    this.prefix = normalizeKeyPrefix(options.keyPrefix ?? process.env.REDIS_KEY_PREFIX);
    this.fallback = options.fallback ?? new InMemoryEvidenceHashStore();
  }

  private get indexKey(): string {
    return `${this.prefix}:ai:evidence:hashes`;
  }

  private getReadyClient(): Redis | null {
    if (this.redisClient && this.redisClient.status === "ready") {
      return this.redisClient;
    }
    if (this.redisManager?.isReady()) {
      return this.redisManager.getCommandClient();
    }
    return null;
  }

  async saveHash(record: StoredImageEvidenceHash): Promise<void> {
    await this.fallback.saveHash(record);
    const client = this.getReadyClient();
    if (!client) return;

    try {
      await client.lpush(this.indexKey, JSON.stringify(record));
      await client.ltrim(this.indexKey, 0, 1999);
    } catch {
      // Fallback already persisted in-memory
    }
  }

  async listAll(mediaKind?: "image" | "audio"): Promise<StoredImageEvidenceHash[]> {
    const client = this.getReadyClient();
    if (!client) {
      return this.fallback.listAll(mediaKind);
    }

    try {
      const rawList = await client.lrange(this.indexKey, 0, 500);
      if (rawList.length === 0) {
        return this.fallback.listAll(mediaKind);
      }
      return rawList
        .map((r) => JSON.parse(r) as StoredImageEvidenceHash)
        .filter((r) => !mediaKind || (r.mediaKind ?? "image") === mediaKind);
    } catch {
      return this.fallback.listAll(mediaKind);
    }
  }

  async findMatches(
    fingerprint: ImageHashFingerprint,
    options?: { excludeEvidenceId?: string; maxHammingDistance?: number },
  ): Promise<ImageDuplicateCandidate[]> {
    const records = await this.listAll("image");
    const maxHamming =
      options?.maxHammingDistance ??
      (fingerprint.perceptualMethod === "dhash64-png"
        ? DUPLICATE_THRESHOLDS.IMAGE_NEAR_DUPLICATE_MAX_HAMMING
        : DUPLICATE_THRESHOLDS.SIMHASH_MAX_HAMMING);

    const candidates: ImageDuplicateCandidate[] = [];
    for (const rec of records) {
      if (options?.excludeEvidenceId && rec.evidenceId === options.excludeEvidenceId) {
        continue;
      }
      if (rec.sha256 === fingerprint.sha256) {
        candidates.push({
          evidenceId: rec.evidenceId,
          reportId: rec.reportId,
          incidentId: rec.incidentId,
          matchType: "EXACT",
          hammingDistance: 0,
          similarityScore: 1,
          createdAt: rec.createdAt,
        });
      } else {
        const comparePerceptual =
          fingerprint.perceptualMethod === "dhash64-png" &&
          rec.perceptualMethod === "dhash64-png" &&
          rec.perceptualHash;
        const dist = computeHexHammingDistance(
          comparePerceptual ? rec.perceptualHash! : rec.nearDuplicateHash,
          comparePerceptual
            ? fingerprint.perceptualHash
            : fingerprint.nearDuplicateHash,
        );
        if (dist <= maxHamming) {
          candidates.push({
            evidenceId: rec.evidenceId,
            reportId: rec.reportId,
            incidentId: rec.incidentId,
            matchType: "NEAR_DUPLICATE",
            hammingDistance: dist,
            similarityScore: Number(((64 - dist) / 64).toFixed(3)),
            createdAt: rec.createdAt,
          });
        }
      }
    }

    return candidates.sort((a, b) => a.hammingDistance - b.hammingDistance);
  }
}

export async function screenImageForDuplicates(params: {
  bytes: Buffer;
  evidenceId: string;
  reportId?: string;
  incidentId?: string;
  reporterUserId?: string;
  latitude?: number;
  longitude?: number;
  observedAt?: string;
  uploadedAt?: string;
  visualContextSummary?: string;
  objectKey?: string;
  hashStore: EvidenceHashStorePort;
  persistHash?: boolean;
}): Promise<ImageDuplicateScreeningResult> {
  const fingerprint = computeImageFingerprints(params.bytes);
  const candidates = await params.hashStore.findMatches(fingerprint, {
    excludeEvidenceId: params.evidenceId,
  });

  if (params.persistHash !== false) {
    await params.hashStore.saveHash({
      evidenceId: params.evidenceId,
      mediaKind: "image",
      reportId: params.reportId,
      incidentId: params.incidentId,
      reporterUserId: params.reporterUserId,
      sha256: fingerprint.sha256,
      perceptualHash: fingerprint.perceptualHash,
      perceptualMethod: fingerprint.perceptualMethod,
      nearDuplicateHash: fingerprint.nearDuplicateHash,
      latitude: params.latitude,
      longitude: params.longitude,
      observedAt: params.observedAt,
      uploadedAt: params.uploadedAt,
      visualContextSummary: params.visualContextSummary,
      objectKey: params.objectKey,
      createdAt: new Date().toISOString(),
    });
  }

  return {
    sha256: fingerprint.sha256,
    perceptualHash: fingerprint.perceptualHash,
    perceptualMethod: fingerprint.perceptualMethod,
    nearDuplicateHash: fingerprint.nearDuplicateHash,
    exactDuplicateDetected: candidates.some((c) => c.matchType === "EXACT"),
    nearDuplicateDetected: candidates.some((c) => c.matchType === "NEAR_DUPLICATE"),
    candidates,
  };
}
