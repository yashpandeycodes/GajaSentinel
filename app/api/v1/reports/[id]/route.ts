
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";
import { getOpsMetadata } from "@/lib/pg-operational-store";
import { reportIdSchema } from "@/lib/validators/report.validator";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();

    if (!auth.authorized) {
      return auth.response;
    }

    const { id } = await context.params;

    if (!reportIdSchema.safeParse(id).success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid report ID",
        },
        { status: 400 }
      );
    }

    const privileged =
      auth.user.role === "OFFICER" ||
      auth.user.role === "ADMIN";

    const report = await prisma.sightingReport.findFirst({
      where: {
        id,
        ...(privileged
          ? {}
          : { reporterId: auth.user.id }),
      },
      ...(privileged
        ? {
            include: {
              analyses: {
                orderBy: { createdAt: "desc" },
              },
            },
          }
        : {}),
    });

    if (!report) {
      return NextResponse.json(
        {
          success: false,
          message: "Report not found",
        },
        { status: 404 }
      );
    }

    const opsMetadata = privileged
      ? await getOpsMetadata("report", report.id).catch(() => null)
      : null;

    return NextResponse.json(
      {
        success: true,
        report: {
          ...report,
          ...(opsMetadata ? { opsMetadata } : {}),
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("[GET REPORT ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
