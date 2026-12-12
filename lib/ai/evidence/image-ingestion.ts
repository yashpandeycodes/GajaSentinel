import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CITIZEN_UPLOAD_CONFIG } from "@/lib/citizen/validation";
import { assertServerSide } from "../config";
import { AIServiceError } from "../errors";

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const EXTENSION_TO_MIME: Record<string, AllowedImageMimeType> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const MIME_TO_EXTENSION: Record<AllowedImageMimeType, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export function getMaxImageBytes(): number {
  const raw = process.env.AI_MAX_IMAGE_BYTES;
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 25 * 1024 * 1024) {
      return Math.floor(parsed);
    }
  }
  return CITIZEN_UPLOAD_CONFIG.maxImageSizeBytes; // 5 MB default
}

/**
 * Rejects any client-supplied filesystem paths or traversal attempts.
 */
export function assertNoClientFilePath(input: unknown): void {
  if (typeof input !== "string" || input.trim().length === 0) return;
  const val = input.trim();
  if (
    val.startsWith("file://") ||
    val.includes("..") ||
    /^[a-zA-Z]:[\\/]/.test(val) ||
    val.startsWith("/") ||
    val.startsWith("\\")
  ) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: "Client-provided local file paths are not permitted.",
      retryable: false,
      statusCode: 400,
    });
  }
}

function detectMimeFromMagicBytes(buf: Buffer): AllowedImageMimeType | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF <4 bytes> WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

function validateImageIntegrity(buf: Buffer, mime: AllowedImageMimeType): void {
  if (buf.length < 32) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: "Uploaded image file is truncated or corrupted.",
      retryable: false,
      statusCode: 400,
    });
  }

  if (mime === "image/png") {
    // Must contain IHDR chunk near header and IEND chunk
    const hasIhdr = buf.subarray(12, 16).toString("ascii") === "IHDR";
    const hasIend = buf.includes(Buffer.from("IEND", "ascii"));
    if (!hasIhdr || !hasIend) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: "PNG image structure is corrupted or incomplete.",
        retryable: false,
        statusCode: 400,
      });
    }
  } else if (mime === "image/jpeg") {
    // Check for JPEG EOI marker (FF D9) near the end (allowing trailing padding bytes)
    const tail = buf.subarray(Math.max(0, buf.length - 64));
    let foundEoi = false;
    for (let i = 0; i < tail.length - 1; i += 1) {
      if (tail[i] === 0xff && tail[i + 1] === 0xd9) {
        foundEoi = true;
        break;
      }
    }
    if (!foundEoi) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: "JPEG image is truncated or missing end-of-image marker.",
        retryable: false,
        statusCode: 400,
      });
    }
  } else if (mime === "image/webp") {
    const riffSize = buf.readUInt32LE(4);
    if (riffSize < 12 || buf.length < 16) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: "WebP image header is corrupted.",
        retryable: false,
        statusCode: 400,
      });
    }
  }
}

export interface ValidatedImageUpload {
  bytes: Buffer;
  mimeType: AllowedImageMimeType;
  extension: string;
  sizeBytes: number;
  safeFilename: string;
}

export function validateUploadedImage(params: {
  bytes: Buffer;
  declaredMimeType?: string | null;
  originalFilename?: string | null;
  maxBytes?: number;
}): ValidatedImageUpload {
  const maxBytes = params.maxBytes ?? getMaxImageBytes();
  const { bytes, declaredMimeType, originalFilename } = params;

  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: "Uploaded image file is empty.",
      retryable: false,
      statusCode: 400,
    });
  }

  if (bytes.length > maxBytes) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: `Image exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      retryable: false,
      statusCode: 400,
    });
  }

  if (originalFilename) {
    // Only use basename for extension inspection; never trust directory segments
    if (originalFilename.includes("..") || originalFilename.includes("\0")) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: "Invalid filename.",
        retryable: false,
        statusCode: 400,
      });
    }
    const ext = path.extname(path.basename(originalFilename)).toLowerCase();
    if (ext && !(ext in EXTENSION_TO_MIME)) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: `Unsupported image file extension "${ext}". Allowed: .jpg, .jpeg, .png, .webp.`,
        retryable: false,
        statusCode: 400,
      });
    }
  }

  if (
    declaredMimeType &&
    !ALLOWED_IMAGE_MIME_TYPES.includes(declaredMimeType.toLowerCase() as AllowedImageMimeType)
  ) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: `Unsupported image MIME type "${declaredMimeType}". Allowed: image/jpeg, image/png, image/webp.`,
      retryable: false,
      statusCode: 400,
    });
  }

  const detectedMime = detectMimeFromMagicBytes(bytes);
  if (!detectedMime) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: "File content is corrupted or does not match a valid JPEG, PNG, or WebP signature.",
      retryable: false,
      statusCode: 400,
    });
  }

  if (declaredMimeType && declaredMimeType.toLowerCase() !== detectedMime) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: `Declared MIME type (${declaredMimeType}) does not match actual image format (${detectedMime}).`,
      retryable: false,
      statusCode: 400,
    });
  }

  if (originalFilename) {
    const ext = path.extname(path.basename(originalFilename)).toLowerCase();
    if (ext && EXTENSION_TO_MIME[ext] !== detectedMime) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: `File extension "${ext}" does not match detected image format (${detectedMime}).`,
        retryable: false,
        statusCode: 400,
      });
    }
  }

  validateImageIntegrity(bytes, detectedMime);

  const extension = MIME_TO_EXTENSION[detectedMime];
  return {
    bytes,
    mimeType: detectedMime,
    extension,
    sizeBytes: bytes.length,
    safeFilename: `${crypto.randomUUID()}${extension}`,
  };
}

export interface StoredEvidenceObject {
  objectKey: string;
  storageUri: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storedAt: string;
}

/**
 * Abstraction for original image & audio evidence persistence (object storage / local vault).
 */
export interface EvidenceStoragePort {
  putImage(validated: ValidatedImageUpload): Promise<StoredEvidenceObject>;
  getImageBytes(objectKey: string): Promise<Buffer | null>;
  putObject?(params: {
    folder: string;
    safeFilename: string;
    bytes: Buffer;
    mimeType: string;
  }): Promise<StoredEvidenceObject>;
  getObjectBytes?(objectKey: string): Promise<Buffer | null>;
}

export class InMemoryEvidenceStorageAdapter implements EvidenceStoragePort {
  private readonly objects = new Map<string, { meta: StoredEvidenceObject; bytes: Buffer }>();

  async putObject(params: {
    folder: string;
    safeFilename: string;
    bytes: Buffer;
    mimeType: string;
  }): Promise<StoredEvidenceObject> {
    const objectKey = `${params.folder}/${params.safeFilename}`;
    const sha256 = crypto.createHash("sha256").update(params.bytes).digest("hex");
    const meta: StoredEvidenceObject = {
      objectKey,
      storageUri: `memory://${objectKey}`,
      mimeType: params.mimeType,
      sizeBytes: params.bytes.length,
      sha256,
      storedAt: new Date().toISOString(),
    };
    this.objects.set(objectKey, { meta, bytes: Buffer.from(params.bytes) });
    return structuredClone(meta);
  }

  async getObjectBytes(objectKey: string): Promise<Buffer | null> {
    const found = this.objects.get(objectKey);
    return found ? Buffer.from(found.bytes) : null;
  }

  async putImage(validated: ValidatedImageUpload): Promise<StoredEvidenceObject> {
    return this.putObject({
      folder: "evidence/sightings",
      safeFilename: validated.safeFilename,
      bytes: validated.bytes,
      mimeType: validated.mimeType,
    });
  }

  async getImageBytes(objectKey: string): Promise<Buffer | null> {
    return this.getObjectBytes(objectKey);
  }
}

export class LocalEvidenceStorageAdapter implements EvidenceStoragePort {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    assertServerSide("LocalEvidenceStorageAdapter");
    const defaultBase =
      process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
        ? path.join(/*turbopackIgnore: true*/ os.tmpdir(), "gajasentinel-evidence")
        : path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "evidence");
    this.rootDir = path.resolve(
      /*turbopackIgnore: true*/ rootDir ?? process.env.EVIDENCE_STORAGE_DIR ?? defaultBase,
    );
  }

  private resolveSafeKey(objectKey: string): string {
    const normalized = objectKey.replace(/\\/g, "/").replace(/^\/+/, "");
    if (normalized.includes("..")) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: "Invalid evidence object key.",
        retryable: false,
        statusCode: 400,
      });
    }
    const target = path.resolve(this.rootDir, normalized);
    if (!target.startsWith(this.rootDir)) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: "Resolved evidence path escapes storage root.",
        retryable: false,
        statusCode: 400,
      });
    }
    return target;
  }

  async putObject(params: {
    folder: string;
    safeFilename: string;
    bytes: Buffer;
    mimeType: string;
  }): Promise<StoredEvidenceObject> {
    const objectKey = `${params.folder}/${params.safeFilename}`;
    const targetPath = this.resolveSafeKey(objectKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, params.bytes);

    const sha256 = crypto.createHash("sha256").update(params.bytes).digest("hex");
    return {
      objectKey,
      storageUri: `local-vault://${objectKey}`,
      mimeType: params.mimeType,
      sizeBytes: params.bytes.length,
      sha256,
      storedAt: new Date().toISOString(),
    };
  }

  async getObjectBytes(objectKey: string): Promise<Buffer | null> {
    try {
      const targetPath = this.resolveSafeKey(objectKey);
      return await fs.readFile(targetPath);
    } catch {
      return null;
    }
  }

  async putImage(validated: ValidatedImageUpload): Promise<StoredEvidenceObject> {
    return this.putObject({
      folder: "sightings",
      safeFilename: validated.safeFilename,
      bytes: validated.bytes,
      mimeType: validated.mimeType,
    });
  }

  async getImageBytes(objectKey: string): Promise<Buffer | null> {
    return this.getObjectBytes(objectKey);
  }
}

