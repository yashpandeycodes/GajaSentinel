import { SignJWT } from "jose";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorization";
import { queryDirectPostgisSnapshot } from "@/lib/geo/postgis-bridge";
import { prisma } from "@/lib/prisma";

const DEFAULT_DIVISION_ID = "Odisha Forest Division";

function getSigningSecret(): Uint8Array | null {
  const secret =
    process.env.AUTH_JWT_SECRET?.trim() || process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 16) return null;
  return new TextEncoder().encode(secret);
}

function getRealtimeBaseUrl(): string {
  return (
    process.env.REALTIME_INTERNAL_URL?.trim() ||
    process.env.NEXT_PUBLIC_REALTIME_URL?.trim() ||
    "http://localhost:4000"
  ).replace(/\/+$/, "");
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(["OFFICER", "ADMIN", "RESPONDER"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const url = new URL(request.url);
    const divisionId = url.searchParams.get("divisionId") || DEFAULT_DIVISION_ID;

    const [incidents, responders] = await Promise.all([
      prisma.incident.findMany({
        where: {
          status: {
            notIn: ["CLOSED"],
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          title: true,
          village: true,
          district: true,
          latitude: true,
          longitude: true,
          riskLevel: true,
          status: true,
          elephantCount: true,
          verifiedAt: true,
          createdAt: true,
        },
      }),
      prisma.responderProfile.findMany({
        include: {
          user: {
            select: { id: true, name: true, email: true, isActive: true },
          },
          assignments: {
            where: {
              status: { in: ["PENDING", "ACCEPTED", "EN_ROUTE", "ON_SITE"] },
            },
            take: 1,
            select: {
              id: true,
              incidentId: true,
              status: true,
            },
          },
        },
      }),
    ]);

    type RealtimeGeoSnapshot = {
      geofences?: unknown[];
      villages?: unknown[];
      clusters?: unknown[];
      responders?: Array<{
        id?: string;
        latitude?: number;
        longitude?: number;
        isStale?: boolean;
        accuracyMeters?: number;
      }>;
    };

    // Optionally enrich from Member 3 PostGIS + Redis spatial snapshot when running
    let realtimeSnapshot: RealtimeGeoSnapshot | null = null;
    let realtimeCandidates: unknown[] = [];

    const secret = getSigningSecret();
    if (secret) {
      try {
        const token = await new SignJWT({
          userId: auth.user.id,
          role: auth.user.role.toLowerCase(),
          divisionId,
          displayName: auth.user.name,
        })
          .setProtectedHeader({ alg: "HS256" })
          .setSubject(auth.user.id)
          .setIssuedAt()
          .setExpirationTime("2m")
          .sign(secret);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        try {
          const snapRes = await fetch(
            `${getRealtimeBaseUrl()}/api/v1/geo/snapshot?divisionId=${encodeURIComponent(divisionId)}`,
            {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
              signal: controller.signal,
            },
          );
          if (snapRes.ok) {
            realtimeSnapshot = (await snapRes.json()) as RealtimeGeoSnapshot;
          }

          const incidentIdParam = url.searchParams.get("incidentId");
          if (
            incidentIdParam &&
            (auth.user.role === "OFFICER" || auth.user.role === "ADMIN")
          ) {
            const candRes = await fetch(
              `${getRealtimeBaseUrl()}/api/v1/ai/incidents/${encodeURIComponent(incidentIdParam)}/candidates`,
              {
                headers: { Authorization: `Bearer ${token}` },
                cache: "no-store",
                signal: controller.signal,
              },
            );
            if (candRes.ok) {
              const candJson = (await candRes.json()) as {
                candidates?: unknown[];
              };
              realtimeCandidates = candJson.candidates ?? [];
            }
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // Member 3 server optional when querying Next.js geo snapshot directly
      }
    }

    const directPostgis =
      realtimeSnapshot &&
      ((realtimeSnapshot.geofences?.length ?? 0) > 0 ||
        (realtimeSnapshot.villages?.length ?? 0) > 0)
        ? null
        : await queryDirectPostgisSnapshot(divisionId);

    return NextResponse.json(
      {
        success: true,
        divisionId,
        realtimeConnected: Boolean(realtimeSnapshot),
        incidents,
        responders,
        geofences:
          realtimeSnapshot?.geofences && realtimeSnapshot.geofences.length > 0
            ? realtimeSnapshot.geofences
            : (directPostgis?.geofences ?? []),
        villages:
          realtimeSnapshot?.villages && realtimeSnapshot.villages.length > 0
            ? realtimeSnapshot.villages
            : (directPostgis?.villages ?? []),
        clusters:
          realtimeSnapshot?.clusters && realtimeSnapshot.clusters.length > 0
            ? realtimeSnapshot.clusters
            : (directPostgis?.clusters ?? []),
        candidates: realtimeCandidates,
        timestamp: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("[GEO SNAPSHOT ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to build geospatial snapshot." },
      { status: 500 },
    );
  }
}
