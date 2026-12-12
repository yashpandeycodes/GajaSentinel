
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import {
  createAssignmentSchema,
  assignmentQuerySchema,
} from "@/lib/validators/assignment.validator";

import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";
import type { Prisma } from
  "@/generated/prisma/client";

class DispatchError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

const assignmentInclude = {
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
} satisfies Prisma.AssignmentInclude;


// CREATE ASSIGNMENT

export async function POST(request: Request) {
  try {
    const auth = await requireAuth([
      "OFFICER",
      "ADMIN",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const body = await request.json().catch(() => null);

    const result =
      createAssignmentSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid assignment data",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      incidentId,
      responderId,
      instructions,
    } = result.data;

    const assignment = await prisma.$transaction(
      async (tx) => {

        const incident = await tx.incident.findUnique({
          where: { id: incidentId },
        });

        if (!incident) {
          throw new DispatchError(
            "Incident not found",
            404
          );
        }

        const dispatchableStatuses = [
          "VERIFIED",
          "RESPONSE_PLANNED",
          "RESPONDING",
          "ESCALATED",
        ];

        if (
          !dispatchableStatuses.includes(incident.status)
        ) {
          throw new DispatchError(
            "Incident is not eligible for dispatch",
            409
          );
        }

        // Reserve the incident row against
        // concurrent lifecycle modifications.
        const incidentClaim =
          await tx.incident.updateMany({
            where: {
              id: incidentId,
              status: incident.status,
              updatedAt: incident.updatedAt,
            },
            data: {
              status:
                incident.status === "VERIFIED"
                  ? "RESPONSE_PLANNED"
                  : incident.status,
              updatedAt: new Date(),
            },
          });

        if (incidentClaim.count !== 1) {
          throw new DispatchError(
            "Incident changed. Refresh and retry.",
            409
          );
        }

        const responder =
          await tx.responderProfile.findUnique({
            where: { id: responderId },
            include: {
              user: {
                select: {
                  isActive: true,
                  role: true,
                },
              },
            },
          });

        if (!responder) {
          throw new DispatchError(
            "Responder not found",
            404
          );
        }

        if (
          !responder.user.isActive ||
          responder.user.role !== "RESPONDER"
        ) {
          throw new DispatchError(
            "Responder account is not eligible",
            409
          );
        }

        // Atomically reserve the responder.
        const reserved =
          await tx.responderProfile.updateMany({
            where: {
              id: responderId,
              status: "AVAILABLE",

              user: {
                isActive: true,
                role: "RESPONDER",
              },

              assignments: {
                none: {
                  status: {
                    in: [
                      "PENDING",
                      "ACCEPTED",
                      "EN_ROUTE",
                      "ON_SITE",
                    ],
                  },
                },
              },
            },

            data: {
              status: "ASSIGNED",
            },
          });

        if (reserved.count !== 1) {
          throw new DispatchError(
            "Responder is unavailable or already assigned",
            409
          );
        }

        return tx.assignment.create({
          data: {
            incidentId,
            responderId,
            assignedById: auth.user.id,
            instructions,
            status: "PENDING",
          },

          include: assignmentInclude,
        });
      }
    );

    void publishRealtimeDomainEvent({
      eventName: "assignment:created",
      divisionId: assignment.responder?.division ?? undefined,
      actorUserId: auth.user.id,
      payload: {
        assignmentId: assignment.id,
        incidentId: assignment.incidentId,
        responderId: assignment.responderId,
        status: "assigned",
        approvedByOfficerId: auth.user.id,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Responder assigned successfully",
        assignment,
      },
      { status: 201 }
    );

  } catch (error) {
    if (error instanceof DispatchError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: error.status }
      );
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Assignment conflicts with an existing record",
        },
        { status: 409 }
      );
    }

    console.error("[CREATE ASSIGNMENT ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}


// LIST ASSIGNMENTS

export async function GET(request: Request) {
  try {
    const auth = await requireAuth([
      "OFFICER",
      "ADMIN",
      "RESPONDER",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const url = new URL(request.url);

    const result = assignmentQuerySchema.safeParse(
      Object.fromEntries(url.searchParams)
    );

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid query parameters",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      page,
      limit,
      status,
      incidentId,
      responderId,
    } = result.data;

    const where: Prisma.AssignmentWhereInput = {};

    if (status) {
      where.status = status;
    }

    if (incidentId) {
      where.incidentId = incidentId;
    }

    if (responderId) {
      where.responderId = responderId;
    }

    // Responders can only see their own assignments.
    if (auth.user.role === "RESPONDER") {
      where.responder = {
        userId: auth.user.id,
      };
    }

    const [assignments, total] = await Promise.all([
      prisma.assignment.findMany({
        where,

        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],

        skip: (page - 1) * limit,
        take: limit,

        include: assignmentInclude,
      }),

      prisma.assignment.count({ where }),
    ]);

    return NextResponse.json(
      {
        success: true,
        assignments,

        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch (error) {
    console.error("[LIST ASSIGNMENTS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
