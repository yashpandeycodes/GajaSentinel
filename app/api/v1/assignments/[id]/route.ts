
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import { assignmentIdSchema } from
  "@/lib/validators/assignment.validator";

export async function GET(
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

    const assignment = await prisma.assignment.findFirst({
      where: {
        id,

        ...(auth.user.role === "RESPONDER"
          ? {
              responder: {
                userId: auth.user.id,
              },
            }
          : {}),
      },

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

    if (!assignment) {
      return NextResponse.json(
        {
          success: false,
          message: "Assignment not found",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        assignment,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch (error) {
    console.error("[GET ASSIGNMENT ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
