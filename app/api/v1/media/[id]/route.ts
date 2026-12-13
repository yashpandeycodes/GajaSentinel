import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorization";
import { getEvidenceMediaById } from "@/lib/pg-operational-store";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireAuth(["CITIZEN", "OFFICER", "ADMIN", "RESPONDER"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const media = await getEvidenceMediaById(decodedId);

    if (!media) {
      return NextResponse.json(
        { success: false, message: "Media artifact not found" },
        { status: 404 },
      );
    }

    if (auth.user.role === "CITIZEN" && media.ownerUserId !== auth.user.id) {
      const mediaPath = `/api/v1/media/${encodeURIComponent(decodedId)}`;
      const owningReport = await prisma.sightingReport
        .findFirst({
          where: {
            OR: [
              { imageUrl: mediaPath },
              { audioUrl: mediaPath },
              { videoUrl: mediaPath },
            ],
          },
          select: { reporterId: true },
        })
        .catch(() => null);

      if (!owningReport || owningReport.reporterId !== auth.user.id) {
        return NextResponse.json(
          { success: false, message: "Forbidden" },
          { status: 403 },
        );
      }
    }

    return new NextResponse(new Uint8Array(media.dataBytes), {
      status: 200,
      headers: {
        "Content-Type": media.mimeType || "application/octet-stream",
        "Content-Length": String(media.dataBytes.length),
        "Content-Disposition": `inline; filename="${media.fileName}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    console.error("[MEDIA STREAM ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to stream evidence media" },
      { status: 500 },
    );
  }
}
