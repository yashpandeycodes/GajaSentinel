
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import {
  assignmentIdSchema,
  updateAssignmentStatusSchema,
} from "@/lib/validators/assignment.validator";

import {
  ACTIVE_ASSIGNMENT_STATUSES,
  canTransitionAssignment,
  getAllowedAssignmentTransitions,
  getResponderStatus,
} from "@/lib/assignment-lifecycle";
import { mergeOpsMetadata, recordGovernanceAudit } from "@/lib/pg-operational-store";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";

import type { Prisma } from
  "@/generated/prisma/client";

class AssignmentError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth([
      "OFFICER",
      "ADMIN",
      "RESPONDER",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const { id } = await context.params;

    if (!assignmentIdSchema.safeParse(id).success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid assignment ID",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);

    const result =
      updateAssignmentStatusSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid assignment status",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const nextStatus = result.data.status;
    const isResponder = auth.user.role === "RESPONDER";

    // Only officers and admins can cancel assignments.
    if (isResponder && nextStatus === "CANCELLED") {
      return NextResponse.json(
        {
          success: false,
          message: "Responders cannot cancel assignments",
        },
        { status: 403 }
      );
    }

    // Officers cannot impersonate responder actions.
    if (!isResponder && nextStatus !== "CANCELLED") {
      return NextResponse.json(
        {
          success: false,
          message: "Only the assigned responder can perform this action",
        },
        { status: 403 }
      );
    }

    const outcome = await prisma.$transaction(
      async (tx) => {

        const assignment = await tx.assignment.findFirst({
          where: {
            id,

            ...(isResponder
              ? {
                  responder: {
                    userId: auth.user.id,
                  },
                }
              : {}),
          },

          include: {
            incident: true,
            responder: true,
          },
        });

        if (!assignment) {
          throw new AssignmentError(
            "Assignment not found",
            404
          );
        }

        if (
          !canTransitionAssignment(
            assignment.status,
            nextStatus
          )
        ) {
          throw new AssignmentError(
            `Invalid transition. Allowed: ${
              getAllowedAssignmentTransitions(
                assignment.status
              ).join(", ") || "none"
            }`,
            409
          );
        }

        // Allow cancellation to clean up inconsistent
        // inactive incidents, but block operational progress.
        if (
          nextStatus !== "CANCELLED" &&
          nextStatus !== "REJECTED" &&
          ![
            "RESPONSE_PLANNED",
            "RESPONDING",
            "ESCALATED",
          ].includes(assignment.incident.status)
        ) {
          throw new AssignmentError(
            "Incident is not active",
            409
          );
        }

        // Lock incident first, matching dispatch lock order.
        const incidentClaim =
          await tx.incident.updateMany({
            where: {
              id: assignment.incidentId,
              status: assignment.incident.status,
              updatedAt: assignment.incident.updatedAt,
            },

            data: {
              status:
                nextStatus === "EN_ROUTE" &&
                assignment.incident.status ===
                  "RESPONSE_PLANNED"
                  ? "RESPONDING"
                  : assignment.incident.status,

              updatedAt: new Date(),
            },
          });

        if (incidentClaim.count !== 1) {
          throw new AssignmentError(
            "Incident changed. Refresh and retry.",
            409
          );
        }

        // Reserve responder row before changing assignment.
        const responderClaim =
          await tx.responderProfile.updateMany({
            where: {
              id: assignment.responderId,

              status: getResponderStatus(
                assignment.status
              ),
            },

            data: {
              status: getResponderStatus(nextStatus),
            },
          });

        if (responderClaim.count !== 1) {
          throw new AssignmentError(
            "Responder status is inconsistent or changed",
            409
          );
        }

        const data:
          Prisma.AssignmentUpdateManyMutationInput = {
            status: nextStatus,
          };

        if (nextStatus === "ACCEPTED") {
          data.acceptedAt = new Date();
        }

        if (nextStatus === "ON_SITE") {
          data.arrivedAt = new Date();
        }

        if (nextStatus === "COMPLETED") {
          data.completedAt = new Date();
        }

        const updated = await tx.assignment.updateMany({
          where: {
            id,
            status: assignment.status,
            updatedAt: assignment.updatedAt,
          },
          data,
        });

        if (updated.count !== 1) {
          throw new AssignmentError(
            "Assignment changed. Refresh and retry.",
            409
          );
        }

        // Ensure releasing the responder is safe.
        if (
          getResponderStatus(nextStatus) === "AVAILABLE"
        ) {
          const remainingAssignments =
            await tx.assignment.count({
              where: {
                responderId: assignment.responderId,

                status: {
                  in: ACTIVE_ASSIGNMENT_STATUSES,
                },
              },
            });

          if (remainingAssignments > 0) {
            throw new AssignmentError(
              "Responder has another active assignment",
              409
            );
          }
        }

        const updatedAssignment =
          await tx.assignment.findUniqueOrThrow({
            where: { id },

            include: {
              incident: true,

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

              assignedBy: {
                select: {
                  id: true,
                  name: true,
                  role: true,
                },
              },
            },
          });

        return {
          previousStatus: assignment.status,
          assignment: updatedAssignment,
        };
      }
    );

    if (result.data.rejectionReason) {
      await mergeOpsMetadata({
        entityKind: "assignment",
        entityId: id,
        patch: {
          rejectionReason: result.data.rejectionReason,
          rejectedBy: auth.user.id,
          rejectedAtIso: new Date().toISOString(),
        },
        updatedBy: auth.user.id,
      }).catch(() => {});
    }

    await recordGovernanceAudit({
      category: "PATROL_TEAM",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: `ASSIGNMENT_${nextStatus}`,
      targetId: id,
      details: {
        incidentId: outcome.assignment.incidentId,
        responderId: outcome.assignment.responderId,
        rejectionReason: result.data.rejectionReason ?? null,
      },
    }).catch(() => {});

    const realtimeAssignmentStatus =
      nextStatus === "ACCEPTED" || nextStatus === "EN_ROUTE"
        ? "accepted"
        : nextStatus === "REJECTED" || nextStatus === "CANCELLED"
          ? "rejected"
          : nextStatus === "ON_SITE"
            ? "arrived"
            : "completed";

    void publishRealtimeDomainEvent({
      eventName: "assignment:updated",
      divisionId: outcome.assignment.responder?.division ?? undefined,
      actorUserId: auth.user.id,
      payload: {
        assignmentId: outcome.assignment.id,
        incidentId: outcome.assignment.incidentId,
        responderId: outcome.assignment.responderId,
        status: realtimeAssignmentStatus,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Assignment status updated successfully",
      ...outcome,
    });

  } catch (error) {
    if (error instanceof AssignmentError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: error.status }
      );
    }

    console.error("[ASSIGNMENT STATUS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
