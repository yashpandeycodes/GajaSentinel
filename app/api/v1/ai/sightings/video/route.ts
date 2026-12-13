import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { PgEvidenceStorageAdapter } from "@/lib/ai/evidence/pg-media-storage";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

/**
 * Citizen sighting video clip upload endpoint (`POST /api/v1/ai/sightings/video`).
 * Validates MIME & size, verifies sighting report ownership, stores clip in evidence vault,
 * and updates `SightingReport.videoUrl`.
 */
export async function POST(request: Request) {
  const auth = await requireAuth();
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const formData = await request.formData();
    const rawFile = formData.get("file");
    const reportIdRaw = formData.get("reportId");
    const reportId = typeof reportIdRaw === "string" ? reportIdRaw.trim() : "";

    if (!reportId) {
      return NextResponse.json(
        { success: false, message: "reportId is required." },
        { status: 400 },
      );
    }

    if (!rawFile || typeof rawFile === "string" || typeof rawFile.arrayBuffer !== "function") {
      return NextResponse.json(
        { success: false, message: "Video file upload is required." },
        { status: 400 },
      );
    }

    const mimeType = rawFile.type || "video/mp4";
    if (!ALLOWED_VIDEO_MIMES.has(mimeType)) {
      return NextResponse.json(
        {
          success: false,
          message: "Unsupported video format. Upload MP4, WebM, or MOV.",
        },
        { status: 400 },
      );
    }

    const bytes = Buffer.from(await rawFile.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_VIDEO_BYTES) {
      return NextResponse.json(
        { success: false, message: "Video clip must be between 1 byte and 25 MB." },
        { status: 400 },
      );
    }

    const report = await prisma.sightingReport.findUnique({
      where: { id: reportId },
      select: { id: true, reporterId: true },
    });

    if (!report) {
      return NextResponse.json(
        { success: false, message: "Sighting report not found." },
        { status: 404 },
      );
    }

    if (
      auth.user.role === "CITIZEN" &&
      report.reporterId !== auth.user.id
    ) {
      return NextResponse.json(
        { success: false, message: "Forbidden" },
        { status: 403 },
      );
    }

    const ext =
      mimeType === "video/webm"
        ? ".webm"
        : mimeType === "video/quicktime"
          ? ".mov"
          : ".mp4";
    const safeFilename = `${reportId}-${crypto.randomUUID().slice(0, 8)}${ext}`;
    const storage = new PgEvidenceStorageAdapter();
    const stored = await storage.putObject({
      folder: path.posix.join("evidence", "videos"),
      safeFilename,
      bytes,
      mimeType,
      ownerUserId: auth.user.id,
      reportId,
    });

    await prisma.sightingReport.update({
      where: { id: reportId },
      data: { videoUrl: stored.storageUri },
    });

    return NextResponse.json(
      {
        success: true,
        reportId,
        videoUrl: stored.storageUri,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[VIDEO UPLOAD ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to process sighting video clip." },
      { status: 500 },
    );
  }
}
