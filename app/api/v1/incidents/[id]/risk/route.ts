
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import {
  incidentIdSchema,
  updateIncidentRiskSchema,
} from "@/lib/validators/incident.validator";

export async function PATCH(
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

    const body = await request.json().catch(() => null);

    const result =
      updateIncidentRiskSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid risk level",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const incident = await prisma.incident.findUnique({
      where: { id },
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

    if (
      incident.status === "CLOSED" ||
      incident.status === "RESOLVED"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Risk cannot be changed for an inactive incident",
        },
        { status: 409 }
      );
    }

    const updatedIncident = await prisma.$transaction(
      async (tx) => {
        const updated = await tx.incident.updateMany({
          where: {
            id,
            status: incident.status,
            updatedAt: incident.updatedAt,
          },
          data: {
            riskLevel: result.data.riskLevel,
          },
        });

        if (updated.count !== 1) {
          return null;
        }

        return tx.incident.findUniqueOrThrow({
          where: { id },
        });
      }
    );

    if (!updatedIncident) {
      return NextResponse.json(
        {
          success: false,
          message: "Incident changed. Refresh and retry.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Incident risk level updated successfully",
      previousRiskLevel: incident.riskLevel,
      incident: updatedIncident,
    });

  } catch (error) {
    console.error("[UPDATE INCIDENT RISK ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
