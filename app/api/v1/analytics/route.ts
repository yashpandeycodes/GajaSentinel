import { NextResponse } from "next/server";
import { Pool } from "pg";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";

const globalForAnalyticsPg = globalThis as unknown as {
  analyticsPgPool?: Pool;
};

function getAnalyticsPool(): Pool | null {
  const cs = process.env.DATABASE_URL?.trim();
  if (!cs) return null;
  if (globalForAnalyticsPg.analyticsPgPool) return globalForAnalyticsPg.analyticsPgPool;
  const pool = new Pool({
    connectionString: cs,
    max: 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  globalForAnalyticsPg.analyticsPgPool = pool;
  return pool;
}

function getSeasonLabel(date: Date): "Summer (Mar-May)" | "Monsoon (Jun-Sep)" | "Post-Monsoon / Crop (Oct-Nov)" | "Winter (Dec-Feb)" {
  const m = date.getUTCMonth() + 1;
  if (m >= 3 && m <= 5) return "Summer (Mar-May)";
  if (m >= 6 && m <= 9) return "Monsoon (Jun-Sep)";
  if (m === 10 || m === 11) return "Post-Monsoon / Crop (Oct-Nov)";
  return "Winter (Dec-Feb)";
}

function getTimeBucket(date: Date): "Night (00-05)" | "Dawn (05-08)" | "Day (08-17)" | "Dusk (17-20)" | "Late Evening (20-24)" {
  // Approximate IST (+05:30) from UTC for Odisha operational accuracy
  const istHour = (date.getUTCHours() + 5 + (date.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
  if (istHour < 5) return "Night (00-05)";
  if (istHour < 8) return "Dawn (05-08)";
  if (istHour < 17) return "Day (08-17)";
  if (istHour < 20) return "Dusk (17-20)";
  return "Late Evening (20-24)";
}

export async function GET(request: Request) {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const daysParam = Number(url.searchParams.get("days") ?? 180);
    const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(730, daysParam) : 180;
    const cutoff = new Date(Date.now() - days * 86_400_000);

    const [incidents, reports, assignments, alertNotifications] = await Promise.all([
      prisma.incident.findMany({
        where: { createdAt: { gte: cutoff } },
        orderBy: { createdAt: "desc" },
        take: 1000,
        select: {
          id: true,
          title: true,
          village: true,
          district: true,
          latitude: true,
          longitude: true,
          elephantCount: true,
          riskLevel: true,
          status: true,
          verifiedAt: true,
          resolvedAt: true,
          createdAt: true,
        },
      }),
      prisma.sightingReport.findMany({
        where: { createdAt: { gte: cutoff } },
        orderBy: { createdAt: "desc" },
        take: 1000,
        select: {
          id: true,
          village: true,
          district: true,
          latitude: true,
          longitude: true,
          status: true,
          elephantCount: true,
          observedAt: true,
          createdAt: true,
        },
      }),
      prisma.assignment.findMany({
        where: { createdAt: { gte: cutoff } },
        take: 1000,
        select: {
          id: true,
          status: true,
          createdAt: true,
          acceptedAt: true,
          arrivedAt: true,
          completedAt: true,
          incident: {
            select: {
              district: true,
            },
          },
          responder: {
            select: {
              division: true,
            },
          },
        },
      }),
      prisma.notification.findMany({
        where: {
          type: "VILLAGE_SAFETY_ALERT",
          createdAt: { gte: cutoff },
        },
        select: {
          id: true,
          isRead: true,
        },
      }),
    ]);

    // Optional PostGIS obstructions summary
    let obstructedRoutes: Array<{ divisionId: string; count: number; latestDescription: string }> = [];
    const pool = getAnalyticsPool();
    if (pool) {
      const obsRes = await pool
        .query<{
          division_id: string;
          cnt: string;
          latest_desc: string | null;
        }>(
          `SELECT division_id, COUNT(*)::text AS cnt, MAX(description) AS latest_desc
           FROM road_obstructions
           GROUP BY division_id
           ORDER BY COUNT(*) DESC
           LIMIT 20`,
        )
        .catch(() => ({ rows: [] }));
      obstructedRoutes = obsRes.rows.map((r) => ({
        divisionId: r.division_id,
        count: Number(r.cnt) || 0,
        latestDescription: r.latest_desc || "Reported corridor obstruction",
      }));
    }

    // Monthly & Seasonal trends
    const monthlyMap = new Map<string, { month: string; incidents: number; verified: number; reports: number }>();
    const seasonalMap = new Map<string, { season: string; count: number; criticalOrHigh: number }>();
    const timeOfDayMap = new Map<string, number>();
    const districtMap = new Map<string, { district: string; incidents: number; verified: number; resolved: number; critical: number }>();
    const villageMap = new Map<string, { village: string; district: string; incidentCount: number; verifiedCount: number; totalElephants: number; latestIso: string }>();
    const hotspotGrid = new Map<
      string,
      { id: string; label: string; district: string; latitude: number; longitude: number; incidentCount: number; verifiedCount: number; maxRiskWeight: number; latestIso: string }
    >();

    for (const inc of incidents) {
      const monthKey = inc.createdAt.toISOString().slice(0, 7);
      const mEntry = monthlyMap.get(monthKey) ?? { month: monthKey, incidents: 0, verified: 0, reports: 0 };
      mEntry.incidents += 1;
      if (inc.verifiedAt || inc.status === "VERIFIED" || inc.status === "RESOLVED") {
        mEntry.verified += 1;
      }
      monthlyMap.set(monthKey, mEntry);

      const season = getSeasonLabel(inc.createdAt);
      const sEntry = seasonalMap.get(season) ?? { season, count: 0, criticalOrHigh: 0 };
      sEntry.count += 1;
      if (inc.riskLevel === "CRITICAL" || inc.riskLevel === "HIGH") {
        sEntry.criticalOrHigh += 1;
      }
      seasonalMap.set(season, sEntry);

      const bucket = getTimeBucket(inc.createdAt);
      timeOfDayMap.set(bucket, (timeOfDayMap.get(bucket) ?? 0) + 1);

      const distKey = inc.district?.trim() || "Unspecified District";
      const dEntry = districtMap.get(distKey) ?? { district: distKey, incidents: 0, verified: 0, resolved: 0, critical: 0 };
      dEntry.incidents += 1;
      if (inc.verifiedAt) dEntry.verified += 1;
      if (inc.status === "RESOLVED" || inc.status === "CLOSED") dEntry.resolved += 1;
      if (inc.riskLevel === "CRITICAL" || inc.riskLevel === "HIGH") dEntry.critical += 1;
      districtMap.set(distKey, dEntry);

      const vKey = inc.village?.trim() || distKey;
      const vEntry = villageMap.get(vKey) ?? {
        village: vKey,
        district: distKey,
        incidentCount: 0,
        verifiedCount: 0,
        totalElephants: 0,
        latestIso: inc.createdAt.toISOString(),
      };
      vEntry.incidentCount += 1;
      if (inc.verifiedAt) vEntry.verifiedCount += 1;
      vEntry.totalElephants += inc.elephantCount ?? 1;
      if (inc.createdAt.toISOString() > vEntry.latestIso) {
        vEntry.latestIso = inc.createdAt.toISOString();
      }
      villageMap.set(vKey, vEntry);

      // Spatial density cell (~5km grid at 0.05 deg)
      if (Number.isFinite(inc.latitude) && Number.isFinite(inc.longitude)) {
        const cellLat = Math.round(inc.latitude * 20) / 20;
        const cellLng = Math.round(inc.longitude * 20) / 20;
        const cellKey = `${cellLat.toFixed(2)},${cellLng.toFixed(2)}`;
        const riskWeight =
          inc.riskLevel === "CRITICAL" ? 4 : inc.riskLevel === "HIGH" ? 3 : inc.riskLevel === "MEDIUM" ? 2 : 1;
        const hEntry = hotspotGrid.get(cellKey) ?? {
          id: `hs-${cellKey}`,
          label: inc.village || inc.district || `Corridor Grid ${cellKey}`,
          district: distKey,
          latitude: cellLat,
          longitude: cellLng,
          incidentCount: 0,
          verifiedCount: 0,
          maxRiskWeight: riskWeight,
          latestIso: inc.createdAt.toISOString(),
        };
        hEntry.incidentCount += 1;
        if (inc.verifiedAt) hEntry.verifiedCount += 1;
        hEntry.maxRiskWeight = Math.max(hEntry.maxRiskWeight, riskWeight);
        hotspotGrid.set(cellKey, hEntry);
      }
    }

    for (const rep of reports) {
      const monthKey = rep.createdAt.toISOString().slice(0, 7);
      const mEntry = monthlyMap.get(monthKey) ?? { month: monthKey, incidents: 0, verified: 0, reports: 0 };
      mEntry.reports += 1;
      monthlyMap.set(monthKey, mEntry);
    }

    // Response time calculation
    const acceptMinutes: number[] = [];
    const travelToSiteMinutes: number[] = [];
    const completionMinutes: number[] = [];
    const divisionResponseMap = new Map<string, number[]>();

    for (const asg of assignments) {
      if (asg.acceptedAt) {
        const mins = (asg.acceptedAt.getTime() - asg.createdAt.getTime()) / 60_000;
        if (mins >= 0 && mins <= 1440) acceptMinutes.push(mins);
      }
      if (asg.arrivedAt) {
        const start = asg.acceptedAt ?? asg.createdAt;
        const mins = (asg.arrivedAt.getTime() - start.getTime()) / 60_000;
        if (mins >= 0 && mins <= 1440) {
          travelToSiteMinutes.push(mins);
          const div = asg.responder?.division || asg.incident?.district || "Odisha Forest Division";
          const arr = divisionResponseMap.get(div) ?? [];
          arr.push(mins);
          divisionResponseMap.set(div, arr);
        }
      }
      if (asg.completedAt) {
        const mins = (asg.completedAt.getTime() - asg.createdAt.getTime()) / 60_000;
        if (mins >= 0 && mins <= 10_080) completionMinutes.push(mins);
      }
    }

    const avg = (vals: number[]) =>
      vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;

    const totalAssignments = assignments.length;
    const completedCount = assignments.filter((a) => a.status === "COMPLETED").length;
    const completionRatePct =
      totalAssignments > 0 ? Math.round((completedCount / totalAssignments) * 100) : null;

    const totalAlerts = alertNotifications.length;
    const readAlerts = alertNotifications.filter((n) => n.isRead).length;

    const hotspots = Array.from(hotspotGrid.values())
      .map((h) => ({
        ...h,
        weight: Math.min(1, (h.incidentCount * h.maxRiskWeight) / 8),
      }))
      .sort((a, b) => b.incidentCount - a.incidentCount || b.maxRiskWeight - a.maxRiskWeight)
      .slice(0, 40);

    const currentSeason = getSeasonLabel(new Date());
    const villageTrends = Array.from(villageMap.values())
      .sort((a, b) => b.incidentCount - a.incidentCount)
      .slice(0, 20);

    const predictiveOutlook = villageTrends.slice(0, 6).map((v) => ({
      area: v.village,
      district: v.district,
      historicalVerifiedCount: v.verifiedCount,
      seasonFactor: currentSeason,
      estimatedElevatedLikelihood:
        v.verifiedCount >= 3 ? "HIGHER_HISTORICAL_FREQUENCY" : "MODERATE_MONITORING",
      confidenceNote:
        "Uncertain historical frequency estimate based on past verified reports and seasonal corridor activity; NOT a deterministic elephant movement prediction.",
    }));

    return NextResponse.json(
      {
        success: true,
        windowDays: days,
        totals: {
          incidents: incidents.length,
          verifiedIncidents: incidents.filter((i) => Boolean(i.verifiedAt)).length,
          resolvedIncidents: incidents.filter(
            (i) => i.status === "RESOLVED" || i.status === "CLOSED",
          ).length,
          reports: reports.length,
          assignments: totalAssignments,
          completionRatePct,
          alertDeliveries: totalAlerts,
          alertAcknowledged: readAlerts,
        },
        responseMetrics: {
          avgAcceptMinutes: avg(acceptMinutes),
          avgEnRouteToSiteMinutes: avg(travelToSiteMinutes),
          avgResolutionMinutes: avg(completionMinutes),
          divisionComparisons: Array.from(divisionResponseMap.entries()).map(
            ([division, mins]) => ({
              division,
              avgArrivalMinutes: avg(mins),
              sampleSize: mins.length,
            }),
          ),
        },
        monthlyTrends: Array.from(monthlyMap.values()).sort((a, b) =>
          a.month.localeCompare(b.month),
        ),
        seasonalPatterns: Array.from(seasonalMap.values()),
        timeOfDayDistribution: Array.from(timeOfDayMap.entries()).map(
          ([bucket, count]) => ({ bucket, count }),
        ),
        districtComparison: Array.from(districtMap.values()).sort(
          (a, b) => b.incidents - a.incidents,
        ),
        villageTrends,
        hotspots,
        obstructedRoutes,
        predictiveOutlook,
        generatedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[ANALYTICS API ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to compute historical analytics." },
      { status: 500 },
    );
  }
}
