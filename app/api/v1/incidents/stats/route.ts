import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

export async function GET() {
  try {
    const auth = await requireAuth([
      "OFFICER",
      "ADMIN",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const incidentsByStatusQuery = prisma.incident.groupBy({
      by: ["status"],
      _count: {
        _all: true,
      },
    });

    const incidentsByRiskQuery = prisma.incident.groupBy({
      by: ["riskLevel"],
      _count: {
        _all: true,
      },
    });

    const [
      totalIncidents,
      activeIncidents,
      criticalIncidents,
      highRiskIncidents,
      resolvedIncidents,
      closedIncidents,
      pendingReports,
      availableResponders,
      incidentsByStatus,
      incidentsByRisk,
    ] = await prisma.$transaction([
      prisma.incident.count(),

      prisma.incident.count({
        where: {
          status: {
            notIn: ["RESOLVED", "CLOSED"],
          },
        },
      }),

      prisma.incident.count({
        where: {
          riskLevel: "CRITICAL",
          status: {
            notIn: ["RESOLVED", "CLOSED"],
          },
        },
      }),

      prisma.incident.count({
        where: {
          riskLevel: "HIGH",
          status: {
            notIn: ["RESOLVED", "CLOSED"],
          },
        },
      }),

      prisma.incident.count({
        where: {
          status: "RESOLVED",
        },
      }),

      prisma.incident.count({
        where: {
          status: "CLOSED",
        },
      }),

      prisma.sightingReport.count({
        where: {
          status: {
            in: [
              "SUBMITTED",
              "PENDING_VERIFICATION",
            ],
          },
        },
      }),

      prisma.responderProfile.count({
        where: {
          status: "AVAILABLE",
          user: {
            isActive: true,
          },
        },
      }),

      incidentsByStatusQuery,

      incidentsByRiskQuery,
    ], {
      isolationLevel: "RepeatableRead",
    });

    return NextResponse.json(
      {
        success: true,

        stats: {
          totalIncidents,
          activeIncidents,
          criticalIncidents,
          highRiskIncidents,
          resolvedIncidents,
          closedIncidents,
          pendingReports,
          availableResponders,
        },

        breakdown: {
          byStatus: incidentsByStatus.map((item) => ({
            status: item.status,
            count: item._count._all,
          })),

          byRisk: incidentsByRisk.map((item) => ({
            riskLevel: item.riskLevel,
            count: item._count._all,
          })),
        },

        timestamp: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch (error) {
    console.error("[INCIDENT STATS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
