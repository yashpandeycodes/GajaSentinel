
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";
import { getOpsMetadata, listOpsMetadataByKind } from "@/lib/pg-operational-store";
import { incidentIdSchema } from
  "@/lib/validators/incident.validator";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth([
      "OFFICER",
      "ADMIN",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const { id } = await context.params;

    if (!incidentIdSchema.safeParse(id).success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid incident ID",
        },
        { status: 400 }
      );
    }

    const incident = await prisma.incident.findUnique({
      where: { id },

      include: {
        verifiedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },

        reports: {
          orderBy: {
            createdAt: "desc",
          },

          include: {
            reporter: {
              select: {
                id: true,
                name: true,
              },
            },

            analyses: {
              orderBy: {
                createdAt: "desc",
              },
              select: {
                id: true,
                modelName: true,
                status: true,
                elephantDetected: true,
                elephantCount: true,
                confidence: true,
                riskLevel: true,
                summary: true,
                observations: true,
                rawResponse: true,
                requiresHumanVerification: true,
                createdAt: true,
                completedAt: true,
              },
            },
          },
        },

        assignments: {
          orderBy: {
            createdAt: "desc",
          },

          include: {
            assignedBy: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
            responder: {
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    role: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!incident) {
      return NextResponse.json(
        {
          success: false,
          message: "Incident not found",
        },
        { status: 404 }
      );
    }

    const [incidentMeta, reportMetaMap, assignmentMetaMap] = await Promise.all([
      getOpsMetadata("incident", incident.id).catch(() => null),
      listOpsMetadataByKind("report", incident.reports.map((r) => r.id)).catch(() => new Map()),
      listOpsMetadataByKind("assignment", incident.assignments.map((a) => a.id)).catch(() => new Map()),
    ]);

    return NextResponse.json(
      {
        success: true,
        incident: {
          ...incident,
          ...(incidentMeta ? { opsMetadata: incidentMeta } : {}),
          reports: incident.reports.map((r) => ({
            ...r,
            ...(reportMetaMap.get(r.id) ? { opsMetadata: reportMetaMap.get(r.id) } : {}),
          })),
          assignments: incident.assignments.map((a) => ({
            ...a,
            ...(assignmentMetaMap.get(a.id) ? { opsMetadata: assignmentMetaMap.get(a.id) } : {}),
          })),
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch (error) {
    console.error("[GET INCIDENT ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
