import { NextResponse } from "next/server";
import { getAIRuntime } from "@/lib/ai";
import { requireAuth } from "@/lib/authorization";
import { listGovernanceAudits } from "@/lib/pg-operational-store";
import { prisma } from "@/lib/prisma";

/**
 * Super Admin system-wide analytics & governance audit endpoint (`GET /api/v1/admin/overview`).
 * Aggregates platform telemetry across users, reports, incidents, assignments, alerts, and AI audits.
 */
export async function GET() {
  try {
    const auth = await requireAuth(["ADMIN"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const [
      totalUsers,
      activeUsers,
      usersByRole,
      totalReports,
      pendingReports,
      totalIncidents,
      activeIncidents,
      criticalIncidents,
      resolvedIncidents,
      totalAssignments,
      activeAssignments,
      completedAssignments,
      rejectedAssignments,
      totalAnalyses,
      alertsPublished,
      alertConfirmations,
      recentAssignments,
      persistedAnalyses,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.groupBy({ by: ["role"], _count: true }),
      prisma.sightingReport.count(),
      prisma.sightingReport.count({
        where: { status: { in: ["SUBMITTED", "PROCESSING", "PENDING_VERIFICATION"] } },
      }),
      prisma.incident.count(),
      prisma.incident.count({
        where: { status: { notIn: ["RESOLVED", "CLOSED"] } },
      }),
      prisma.incident.count({
        where: {
          riskLevel: "CRITICAL",
          status: { notIn: ["RESOLVED", "CLOSED"] },
        },
      }),
      prisma.incident.count({
        where: { status: { in: ["RESOLVED", "CLOSED"] } },
      }),
      prisma.assignment.count(),
      prisma.assignment.count({
        where: { status: { in: ["PENDING", "ACCEPTED", "EN_ROUTE", "ON_SITE"] } },
      }),
      prisma.assignment.count({ where: { status: "COMPLETED" } }),
      prisma.assignment.count({ where: { status: "REJECTED" } }),
      prisma.aIAnalysis.count(),
      prisma.notification.count({ where: { type: "VILLAGE_SAFETY_ALERT" } }),
      prisma.notification.count({
        where: {
          OR: [
            { type: "VILLAGE_SAFETY_ALERT", isRead: true },
            { type: "ALERT_ACKNOWLEDGEMENT" },
          ],
        },
      }),
      prisma.assignment.findMany({
        orderBy: [{ createdAt: "desc" }],
        take: 25,
        select: {
          id: true,
          status: true,
          instructions: true,
          acceptedAt: true,
          arrivedAt: true,
          completedAt: true,
          createdAt: true,
          incident: {
            select: {
              id: true,
              title: true,
              village: true,
              riskLevel: true,
              status: true,
            },
          },
          responder: {
            select: {
              id: true,
              division: true,
              designation: true,
              user: { select: { name: true, email: true } },
            },
          },
          assignedBy: {
            select: { id: true, name: true, role: true },
          },
        },
      }),
      prisma.aIAnalysis.findMany({
        orderBy: [{ createdAt: "desc" }],
        take: 25,
        select: {
          id: true,
          reportId: true,
          modelName: true,
          status: true,
          elephantDetected: true,
          elephantCount: true,
          confidence: true,
          riskLevel: true,
          summary: true,
          requiresHumanVerification: true,
          createdAt: true,
        },
      }),
    ]);

    const runtime = getAIRuntime();
    const [commanderPlans, operationAudits, governanceAudits] = await Promise.all([
      runtime.forestCommander.store.listCommanderAudits(),
      runtime.auditService.listRecentAudits(25),
      listGovernanceAudits(40).catch(() => []),
    ]);

    const roleCounts = usersByRole.reduce<Record<string, number>>((acc, item) => {
      acc[item.role] = item._count;
      return acc;
    }, {});

    return NextResponse.json(
      {
        success: true,
        analytics: {
          users: {
            total: totalUsers,
            active: activeUsers,
            byRole: roleCounts,
          },
          reports: {
            total: totalReports,
            pendingVerification: pendingReports,
          },
          incidents: {
            total: totalIncidents,
            active: activeIncidents,
            critical: criticalIncidents,
            resolved: resolvedIncidents,
          },
          assignments: {
            total: totalAssignments,
            active: activeAssignments,
            completed: completedAssignments,
            rejected: rejectedAssignments,
          },
          ai: {
            totalAnalyses,
            commanderPlansCount: commanderPlans.length,
            recentOperationAuditsCount: operationAudits.length,
          },
          alerts: {
            deliveries: alertsPublished,
            confirmations: alertConfirmations,
          },
        },
        audits: {
          assignments: recentAssignments,
          commanderPlans,
          persistedAnalyses,
          operationAudits,
          governanceAudits,
        },
        checkedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[ADMIN OVERVIEW ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to load admin overview analytics." },
      { status: 500 },
    );
  }
}
