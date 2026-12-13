import crypto from "node:crypto";
import {
  getEvidenceMediaById,
  saveEvidenceMedia,
  type StoredMediaRecord,
} from "@/lib/pg-operational-store";
import type {
  EvidenceStoragePort,
  StoredEvidenceObject,
  ValidatedImageUpload,
} from "./image-ingestion";

function inferMediaKind(folder: string, mimeType: string): StoredMediaRecord["mediaKind"] {
  const lowerMime = mimeType.toLowerCase();
  const lowerFolder = folder.toLowerCase();
  if (lowerMime.startsWith("image/") || lowerFolder.includes("sighting") && !lowerFolder.includes("voice") && !lowerFolder.includes("video")) {
    return "image";
  }
  if (lowerMime.startsWith("audio/") || lowerFolder.includes("voice") || lowerFolder.includes("audio")) {
    return "audio";
  }
  if (lowerMime.startsWith("video/") || lowerFolder.includes("video")) {
    return "video";
  }
  return "other";
}

/**
 * Persists citizen image, voice, and video evidence in PostgreSQL (with automatic
 * in-memory fallback when DATABASE_URL is unavailable) and exposes a safe HTTP
 * serving URI under `/api/v1/media/<id>`.
 */
export class PgEvidenceStorageAdapter implements EvidenceStoragePort {
  async putObject(params: {
    folder: string;
    safeFilename: string;
    bytes: Buffer;
    mimeType: string;
    ownerUserId?: string;
    reportId?: string | null;
  }): Promise<StoredEvidenceObject> {
    const cleanName = params.safeFilename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const mediaId = `${Date.now().toString(36)}-${cleanName}`;
    const sha256 = crypto.createHash("sha256").update(params.bytes).digest("hex");
    const storedAt = new Date().toISOString();

    await saveEvidenceMedia({
      id: mediaId,
      ownerUserId: params.ownerUserId ?? "system",
      reportId: params.reportId ?? null,
      mediaKind: inferMediaKind(params.folder, params.mimeType),
      mimeType: params.mimeType,
      fileName: cleanName,
      dataBytes: params.bytes,
    });

    return {
      objectKey: mediaId,
      storageUri: `/api/v1/media/${encodeURIComponent(mediaId)}`,
      mimeType: params.mimeType,
      sizeBytes: params.bytes.length,
      sha256,
      storedAt,
    };
  }

  async getObjectBytes(objectKey: string): Promise<Buffer | null> {
    const key = objectKey.split("/").pop() || objectKey;
    const found = await getEvidenceMediaById(key);
    return found ? Buffer.from(found.dataBytes) : null;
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
