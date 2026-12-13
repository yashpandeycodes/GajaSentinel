
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import {
  incidentIdSchema,
  updateIncidentStatusSchema,
} from "@/lib/validators/incident.validator";

import {
  canTransitionIncident,
  getAllowedIncidentTransitions,
} from "@/lib/incident-lifecycle";

import {
  validateIncidentConsistency,
} from "@/lib/incident-consistency";
import {
  mergeOpsMetadata,
  recordGovernanceAudit,
} from "@/lib/pg-operational-store";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";

import type { Prisma } from
  "@/generated/prisma/client";

class IncidentConflict extends Error {}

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
      updateIncidentStatusSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid status data",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const nextStatus = result.data.status;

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
      !canTransitionIncident(
        incident.status,
        nextStatus
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid incident status transition",
          currentStatus: incident.status,
          requestedStatus: nextStatus,
          allowedTransitions:
            getAllowedIncidentTransitions(
              incident.status
            ),
        },
        { status: 409 }
      );
    }

    const data: Prisma.IncidentUncheckedUpdateInput = {
      status: nextStatus,
    };

    if (nextStatus === "VERIFIED") {
      data.verifiedAt = new Date();
      data.verifiedById = auth.user.id;
    }

    if (nextStatus === "RESOLVED") {
      data.resolvedAt = new Date();
    }

    if (
      incident.status === "RESOLVED" &&
      nextStatus === "ESCALATED"
    ) {
      data.resolvedAt = null;
    }

    const updatedIncident =
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.incident.updateMany({
          where: {
            id,
            status: incident.status,
            updatedAt: incident.updatedAt,
          },
          data: {
            updatedAt: new Date(),
          },
        });

        if (claimed.count !== 1) {
          throw new IncidentConflict(
            "Incident changed. Refresh and retry."
          );
        }

        const consistencyError =
          await validateIncidentConsistency(
            tx,
            id,
            nextStatus
          );

        if (consistencyError) {
          throw new IncidentConflict(
            consistencyError
          );
        }

        return tx.incident.update({
          where: { id },
          data,
        });
      });

    if (result.data.resolutionNote || result.data.verificationNote) {
      await mergeOpsMetadata({
        entityKind: "incident",
        entityId: id,
        patch: {
          ...(result.data.resolutionNote
            ? {
                resolutionNote: result.data.resolutionNote,
                resolvedBy: auth.user.id,
                resolvedAtIso: new Date().toISOString(),
              }
            : {}),
          ...(result.data.verificationNote
            ? { verificationNote: result.data.verificationNote }
            : {}),
        },
        updatedBy: auth.user.id,
      }).catch(() => {});
    }

    await recordGovernanceAudit({
      category: nextStatus === "RESOLVED" ? "RESOLUTION" : "VERIFICATION",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: `INCIDENT_STATUS_${nextStatus}`,
      targetId: id,
      details: {
        previousStatus: incident.status,
        nextStatus,
        resolutionNote: result.data.resolutionNote ?? null,
      },
    }).catch(() => {});

    void publishRealtimeDomainEvent({
      eventName:
        nextStatus === "VERIFIED" ? "incident:verified" : "incident:updated",
      actorUserId: auth.user.id,
      payload: {
        incidentId: updatedIncident.id,
        status: updatedIncident.status.toLowerCase(),
        verificationStatus:
          updatedIncident.status === "VERIFIED" || updatedIncident.verifiedAt
            ? "verified"
            : "pending",
        severity:
          updatedIncident.riskLevel === "CRITICAL"
            ? "critical"
            : updatedIncident.riskLevel === "HIGH"
              ? "high"
              : updatedIncident.riskLevel === "LOW"
                ? "low"
                : "medium",
        location: {
          latitude: updatedIncident.latitude,
          longitude: updatedIncident.longitude,
          isApproximate: false,
        },
        ...(updatedIncident.village
          ? { nearbyVillageNames: [updatedIncident.village] }
          : {}),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Incident status updated successfully",
      previousStatus: incident.status,
      incident: updatedIncident,
    });

  } catch (error) {
    if (error instanceof IncidentConflict) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: 409 }
      );
    }

    console.error("[UPDATE INCIDENT STATUS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
