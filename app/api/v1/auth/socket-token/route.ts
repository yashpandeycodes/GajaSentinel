import { SignJWT } from "jose";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const DEFAULT_DIVISION_ID = "Odisha Forest Division";

function getSigningSecret(): Uint8Array {
  const secret =
    process.env.AUTH_JWT_SECRET?.trim() || process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error("AUTH_JWT_SECRET or JWT_SECRET is not configured.");
  }
  return new TextEncoder().encode(secret);
}

/**
 * Issues a short-lived HS256 token for authenticating the browser Socket.IO
 * connection against Member 3's real-time server without exposing gaja_session.
 */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 },
      );
    }

    let responderId: string | undefined;
    let divisionId = DEFAULT_DIVISION_ID;

    if (user.role === "RESPONDER") {
      const profile = await prisma.responderProfile.findUnique({
        where: { userId: user.id },
        select: { id: true, division: true },
      });
      if (profile) {
        responderId = profile.id;
        if (profile.division?.trim()) {
          divisionId = profile.division.trim();
        }
      }
    }

    const token = await new SignJWT({
      userId: user.id,
      role: user.role.toLowerCase(),
      divisionId,
      ...(responderId ? { responderId } : {}),
      displayName: user.name,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(getSigningSecret());

    return NextResponse.json(
      {
        success: true,
        token,
        realtimeUrl:
          process.env.NEXT_PUBLIC_REALTIME_URL?.trim() ||
          "http://localhost:4000",
        user: {
          userId: user.id,
          role: user.role.toLowerCase(),
          divisionId,
          responderId,
          displayName: user.name,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("[SOCKET TOKEN ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Unable to issue realtime token." },
      { status: 500 },
    );
  }
}
