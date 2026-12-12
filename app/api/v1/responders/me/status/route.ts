
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import { updateResponderStatusSchema } from
  "@/lib/validators/responder.validator";

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth([
      "RESPONDER",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const body = await request.json().catch(() => null);

    const result =
      updateResponderStatusSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid responder status",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const responder =
      await prisma.responderProfile.findUnique({
        where: {
          userId: auth.user.id,
        },
      });

    if (!responder) {
      return NextResponse.json(
        {
          success: false,
          message: "Responder profile not found",
        },
        { status: 404 }
      );
    }

    const manualStatuses = [
      "AVAILABLE",
      "UNAVAILABLE",
      "OFF_DUTY",
    ];

    if (!manualStatuses.includes(responder.status)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Cannot change availability during an active assignment",
        },
        { status: 409 }
      );
    }

    const updatedResponder =
      await prisma.$transaction(async (tx) => {

        const updated =
          await tx.responderProfile.updateMany({
            where: {
              id: responder.id,
              status: responder.status,
              updatedAt: responder.updatedAt,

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
              status: result.data.status,
            },
          });

        if (updated.count !== 1) {
          return null;
        }

        return tx.responderProfile.findUniqueOrThrow({
          where: {
            id: responder.id,
          },
        });
      });

    if (!updatedResponder) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Responder has an active assignment or status changed",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Responder availability updated",
      previousStatus: responder.status,
      responder: updatedResponder,
    });

  } catch (error) {
    console.error("[RESPONDER STATUS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
