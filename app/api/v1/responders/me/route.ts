
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

export async function GET() {
  try {
    const auth = await requireAuth([
      "RESPONDER",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const responder =
      await prisma.responderProfile.findUnique({
        where: {
          userId: auth.user.id,
        },

        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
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

    return NextResponse.json(
      {
        success: true,
        responder,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch (error) {
    console.error("[RESPONDER PROFILE ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
