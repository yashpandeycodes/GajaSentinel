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

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusMeters = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * earthRadiusMeters * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface FallbackCandidateInput {
  incident: {
    id: string;
    latitude: number | null;
    longitude: number | null;
  };
  divisionId: string;
  responders: Array<{
    id: string;
    designation: string | null;
    division: string | null;
    status: string;
    currentLatitude: number | null;
    currentLongitude: number | null;
    lastLocationAt: Date | null;
    user: { id: string; name: string; isActive: boolean };
    assignments: Array<{ id: string }>;
  }>;
  liveLocationsByResponderId: Map<
    string,
    { latitude: number; longitude: number; isStale?: boolean }
  >;
}

function buildFallbackPatrolCandidates({
  incident,
  divisionId,
  responders,
  liveLocationsByResponderId,
}: FallbackCandidateInput) {
  if (
    typeof incident.latitude !== "number" ||
    typeof incident.longitude !== "number" ||
    !Number.isFinite(incident.latitude) ||
    !Number.isFinite(incident.longitude)
  ) {
    return [];
  }

  const maxWorkload = 3;
  const approxSpeedMps = 30_000 / 3600; // 30 km/h straight-line estimate
  const distanceLabel =
    "Approximate straight-line distance (no external road routing API configured)";

  const scored = responders.map((resp) => {
    const teamName = resp.user.name || resp.designation || resp.id;
    const teamDivision = resp.division || divisionId;
    const mappedStatus =
      resp.status === "AVAILABLE"
        ? "available"
        : resp.status === "EN_ROUTE" || resp.status === "ASSIGNED"
          ? "dispatched"
          : resp.status === "ON_SITE"
            ? "on_scene"
            : resp.status === "UNAVAILABLE"
              ? "unavailable"
              : "offline";

    const liveLoc =
      liveLocationsByResponderId.get(resp.id) ??
      liveLocationsByResponderId.get(resp.user.id);
    const lat = liveLoc?.latitude ?? resp.currentLatitude;
    const lon = liveLoc?.longitude ?? resp.currentLongitude;

    const hasCoordinates =
      typeof lat === "number" &&
      typeof lon === "number" &&
      Number.isFinite(lat) &&
      Number.isFinite(lon);

    const distanceMeters = hasCoordinates
      ? Math.round(haversineMeters(lat, lon, incident.latitude!, incident.longitude!))
      : 25_000;
    const estimatedTravelMinutes = Math.max(
      0,
      Math.round(((distanceMeters / approxSpeedMps) / 60) * 10) / 10,
    );

    const activeAssignmentCount = resp.assignments.length;
    const eligible =
      resp.user.isActive !== false &&
      (resp.status === "AVAILABLE" ||
        resp.status === "ASSIGNED" ||
        resp.status === "EN_ROUTE" ||
        resp.status === "ON_SITE") &&
      activeAssignmentCount < maxWorkload;

    if (!eligible) {
      const disqualificationReason = !resp.user.isActive
        ? "Responder account inactive"
        : activeAssignmentCount >= maxWorkload
          ? `Workload at capacity (${activeAssignmentCount}/${maxWorkload})`
          : `Team status is '${mappedStatus}'`;

      return {
        responderId: resp.id,
        teamName,
        divisionId: teamDivision,
        status: mappedStatus,
        eligible: false,
        disqualificationReason,
        suitabilityScore: 0,
        distanceMeters,
        estimatedTravelMinutes,
        isStraightLineApprox: true,
        distanceLabel,
        routeFeasible: true,
        obstructedByIds: [] as string[],
        activeAssignmentCount,
        maxWorkload,
        reasons: [disqualificationReason],
      };
    }

    const etaScore = hasCoordinates
      ? 45 / (1 + estimatedTravelMinutes / 20)
      : 10;
    const statusBonus =
      mappedStatus === "available" ? 10 : mappedStatus === "dispatched" ? 4 : 2;
    const workloadScore =
      15 * ((maxWorkload - activeAssignmentCount) / maxWorkload) + statusBonus;
    const capabilityScore = 20;
    const routeScore = 10;
    const suitabilityScore = Math.max(
      0,
      Math.min(
        100,
        Math.round(etaScore + workloadScore + capabilityScore + routeScore),
      ),
    );

    const reasons: string[] = [
      hasCoordinates
        ? `Estimated ${estimatedTravelMinutes} min (${Math.round(distanceMeters)}m) — ${distanceLabel}`
        : "Responder GPS coordinates unavailable; ranked by operational status and workload",
      `Status '${mappedStatus}' with workload ${activeAssignmentCount}/${maxWorkload}`,
    ];

    return {
      responderId: resp.id,
      teamName,
      divisionId: teamDivision,
      status: mappedStatus,
      eligible: true,
      suitabilityScore,
      distanceMeters,
      estimatedTravelMinutes,
      isStraightLineApprox: true,
      distanceLabel,
      routeFeasible: true,
      obstructedByIds: [] as string[],
      activeAssignmentCount,
      maxWorkload,
      reasons,
    };
  });

  scored.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.suitabilityScore !== a.suitabilityScore) {
      return b.suitabilityScore - a.suitabilityScore;
    }
    if (a.distanceMeters !== b.distanceMeters) {
      return a.distanceMeters - b.distanceMeters;
    }
    return a.responderId.localeCompare(b.responderId);
  });

  return scored;
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(["OFFICER", "ADMIN", "RESPONDER"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const url = new URL(request.url);
    const divisionId = url.searchParams.get("divisionId") || DEFAULT_DIVISION_ID;
    const incidentIdParam = url.searchParams.get("incidentId");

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

    const liveLocationsByResponderId = new Map<
      string,
      { latitude: number; longitude: number; isStale?: boolean }
    >();
    for (const r of realtimeSnapshot?.responders ?? []) {
      if (
        r.id &&
        typeof r.latitude === "number" &&
        typeof r.longitude === "number"
      ) {
        liveLocationsByResponderId.set(r.id, {
          latitude: r.latitude,
          longitude: r.longitude,
          isStale: r.isStale,
        });
      }
    }

    let resolvedCandidates = realtimeCandidates;
    if (
      resolvedCandidates.length === 0 &&
      incidentIdParam &&
      (auth.user.role === "OFFICER" || auth.user.role === "ADMIN")
    ) {
      const targetIncident = incidents.find((i) => i.id === incidentIdParam);
      if (targetIncident) {
        resolvedCandidates = buildFallbackPatrolCandidates({
          incident: targetIncident,
          divisionId,
          responders,
          liveLocationsByResponderId,
        });
      }
    }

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
        candidates: resolvedCandidates,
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
