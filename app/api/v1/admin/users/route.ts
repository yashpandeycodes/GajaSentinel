import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

function getRealtimeBaseUrl(): string {
  return (
    process.env.REALTIME_INTERNAL_URL?.trim() ||
    process.env.NEXT_PUBLIC_REALTIME_URL?.trim() ||
    "http://localhost:4000"
  ).replace(/\/+$/, "");
}

export async function GET() {
  try {
    const auth = await requireAuth(["ADMIN"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const users = await prisma.user.findMany({
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        responderProfile: {
          select: {
            id: true,
            division: true,
            designation: true,
            status: true,
          },
        },
      },
    });

    let realtimeStatus: {
      reachable: boolean;
      status: string;
      redis?: unknown;
      postgres?: unknown;
    } = {
      reachable: false,
      status: "unavailable",
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const readyRes = await fetch(`${getRealtimeBaseUrl()}/ready`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const readyJson = (await readyRes.json().catch(() => null)) as {
        status?: string;
        redis?: unknown;
        postgres?: unknown;
      } | null;

      realtimeStatus = {
        reachable: true,
        status: readyJson?.status ?? (readyRes.ok ? "ready" : "unavailable"),
        redis: readyJson?.redis,
        postgres: readyJson?.postgres,
      };
    } catch {
      // Realtime server offline
    } finally {
      clearTimeout(timer);
    }

    return NextResponse.json(
      {
        success: true,
        users,
        systemHealth: {
          database: "connected",
          realtime: realtimeStatus,
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          checkedAt: new Date().toISOString(),
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("[ADMIN USERS ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to load admin directory." },
      { status: 500 },
    );
  }
}
