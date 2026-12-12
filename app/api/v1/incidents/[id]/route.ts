
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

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
                status: true,
                elephantDetected: true,
                elephantCount: true,
                confidence: true,
                riskLevel: true,
                summary: true,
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

    return NextResponse.json(
      {
        success: true,
        incident,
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
