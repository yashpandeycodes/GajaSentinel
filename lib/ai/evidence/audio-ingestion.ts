import crypto from "node:crypto";
import path from "node:path";
import { AIServiceError } from "../errors";
import type { EvidenceStoragePort, StoredEvidenceObject } from "./image-ingestion";

export const ALLOWED_AUDIO_MIME_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/ogg",
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/amr",
  "audio/3gpp",
] as const;

export type AllowedAudioMimeType = (typeof ALLOWED_AUDIO_MIME_TYPES)[number];

const AUDIO_EXTENSION_TO_CANONICAL: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".webm": "audio/webm",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".aac": "audio/aac",
  ".amr": "audio/amr",
  ".3gp": "audio/3gpp",
};

const MIME_TO_CANONICAL: Record<string, { mime: string; ext: string }> = {
  "audio/mpeg": { mime: "audio/mpeg", ext: ".mp3" },
  "audio/mp3": { mime: "audio/mpeg", ext: ".mp3" },
  "audio/wav": { mime: "audio/wav", ext: ".wav" },
  "audio/x-wav": { mime: "audio/wav", ext: ".wav" },
  "audio/wave": { mime: "audio/wav", ext: ".wav" },
  "audio/ogg": { mime: "audio/ogg", ext: ".ogg" },
  "audio/webm": { mime: "audio/webm", ext: ".webm" },
  "audio/mp4": { mime: "audio/mp4", ext: ".m4a" },
  "audio/m4a": { mime: "audio/mp4", ext: ".m4a" },
  "audio/x-m4a": { mime: "audio/mp4", ext: ".m4a" },
  "audio/aac": { mime: "audio/aac", ext: ".aac" },
  "audio/amr": { mime: "audio/amr", ext: ".amr" },
  "audio/3gpp": { mime: "audio/3gpp", ext: ".3gp" },
};

export const DEFAULT_MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

export function getMaxAudioBytes(): number {
  const raw = process.env.AI_MAX_AUDIO_BYTES;
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 25 * 1024 * 1024) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_MAX_AUDIO_BYTES;
}

function detectAudioMimeFromHeader(buf: Buffer): string | null {
  if (buf.length < 12) return null;

  // WAV: RIFF....WAVE
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "audio/wav";
  }

  // OGG: OggS
  if (buf.subarray(0, 4).toString("ascii") === "OggS") {
    return "audio/ogg";
  }

  // WebM / Matroska: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return "audio/webm";
  }

  // MP4 / M4A / 3GP: ....ftyp
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (brand.startsWith("3gp")) return "audio/3gpp";
    return "audio/mp4";
  }

  // AMR: #!AMR
  if (buf.subarray(0, 5).toString("ascii") === "#!AMR") {
    return "audio/amr";
  }

  // MP3: ID3 or MPEG sync frame (FF FB / FF F3 / FF F2)
  if (
    buf.subarray(0, 3).toString("ascii") === "ID3" ||
    (buf[0] === 0xff && (buf[1] === 0xfb || buf[1] === 0xf3 || buf[1] === 0xf2))
  ) {
    return "audio/mpeg";
  }

  // AAC ADTS: FF F1 or FF F9
  if (buf[0] === 0xff && (buf[1] === 0xf1 || buf[1] === 0xf9)) {
    return "audio/aac";
  }

  return null;
}

export interface ValidatedAudioUpload {
  bytes: Buffer;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  sha256: string;
  safeFilename: string;
}

export function validateUploadedAudio(params: {
  bytes: Buffer;
  declaredMimeType?: string | null;
  originalFilename?: string | null;
  maxBytes?: number;
}): ValidatedAudioUpload {
  const maxBytes = params.maxBytes ?? getMaxAudioBytes();
  const { bytes, declaredMimeType, originalFilename } = params;

  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: "Uploaded audio recording is empty.",
      retryable: false,
      statusCode: 400,
    });
  }

  if (bytes.length < 32) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: "Audio recording is too short or corrupted to contain speech.",
      retryable: false,
      statusCode: 400,
    });
  }

  if (bytes.length > maxBytes) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: `Audio recording exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      retryable: false,
      statusCode: 400,
    });
  }

  let extCanonical: string | undefined;
  if (originalFilename) {
    if (originalFilename.includes("..") || originalFilename.includes("\0")) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: "Invalid audio filename.",
        retryable: false,
        statusCode: 400,
      });
    }
    const ext = path.extname(path.basename(originalFilename)).toLowerCase();
    if (ext) {
      extCanonical = AUDIO_EXTENSION_TO_CANONICAL[ext];
      if (!extCanonical) {
        throw new AIServiceError({
          code: "VALIDATION_ERROR",
          message: `Unsupported audio extension "${ext}". Supported: mp3, wav, ogg, webm, m4a, mp4, aac, amr, 3gp.`,
          retryable: false,
          statusCode: 400,
        });
      }
    }
  }

  let declaredCanonical: string | undefined;
  if (declaredMimeType) {
    const normalized = declaredMimeType.split(";")[0]?.trim().toLowerCase() ?? "";
    const entry = MIME_TO_CANONICAL[normalized];
    if (!entry) {
      throw new AIServiceError({
        code: "VALIDATION_ERROR",
        message: `Unsupported audio MIME type "${declaredMimeType}".`,
        retryable: false,
        statusCode: 400,
      });
    }
    declaredCanonical = entry.mime;
  }

  const detectedCanonical = detectAudioMimeFromHeader(bytes);
  if (!detectedCanonical) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: "Audio file header is unrecognized or corrupted.",
      retryable: false,
      statusCode: 400,
    });
  }

  if (declaredCanonical && declaredCanonical !== detectedCanonical) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: `Declared audio MIME (${declaredCanonical}) does not match detected format (${detectedCanonical}).`,
      retryable: false,
      statusCode: 400,
    });
  }

  if (extCanonical && extCanonical !== detectedCanonical) {
    throw new AIServiceError({
      code: "VALIDATION_ERROR",
      message: `Audio file extension does not match detected format (${detectedCanonical}).`,
      retryable: false,
      statusCode: 400,
    });
  }

  const canonicalInfo = MIME_TO_CANONICAL[detectedCanonical] ?? {
    mime: detectedCanonical,
    ext: ".audio",
  };
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");

  return {
    bytes,
    mimeType: canonicalInfo.mime,
    extension: canonicalInfo.ext,
    sizeBytes: bytes.length,
    sha256,
    safeFilename: `${crypto.randomUUID()}${canonicalInfo.ext}`,
  };
}

export async function storeValidatedAudio(
  storage: EvidenceStoragePort,
  validated: ValidatedAudioUpload,
): Promise<StoredEvidenceObject> {
  if (storage.putObject) {
    return storage.putObject({
      folder: "voice-sightings",
      safeFilename: validated.safeFilename,
      bytes: validated.bytes,
      mimeType: validated.mimeType,
    });
  }
  throw new AIServiceError({
    code: "INTERNAL_ERROR",
    message: "Configured evidence storage does not support audio objects.",
    retryable: false,
  });
}

