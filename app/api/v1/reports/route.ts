
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";
import { listOpsMetadataByKind } from "@/lib/pg-operational-store";
import {
  createReportSchema,
  reportQuerySchema,
} from "@/lib/validators/report.validator";

import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";
import type { Prisma } from "@/generated/prisma/client";

// POST: Submit a new elephant sighting
export async function POST(request: Request) {
  try {
    const auth = await requireAuth();

    if (!auth.authorized) {
      return auth.response;
    }

    const body = await request.json().catch(() => null);

    const result = createReportSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid report data",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { observedAt, ...data } = result.data;

    const report = await prisma.sightingReport.create({
      data: {
        ...data,
        reporterId: auth.user.id,
        status: "SUBMITTED",
        observedAt: observedAt
          ? new Date(observedAt)
          : new Date(),
      },
    });

    void publishRealtimeDomainEvent({
      eventName: "sighting:created",
      actorUserId: auth.user.id,
      payload: {
        sightingId: report.id,
        location: {
          latitude: report.latitude,
          longitude: report.longitude,
          isApproximate: false,
        },
        verificationStatus: "pending_review",
        summary: report.description,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Sighting report submitted successfully",
        report,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[CREATE REPORT ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}

// GET: List authorized sighting reports
export async function GET(request: Request) {
  try {
    const auth = await requireAuth();

    if (!auth.authorized) {
      return auth.response;
    }

    const url = new URL(request.url);

    const result = reportQuerySchema.safeParse(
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

    const { page, limit, status } = result.data;

    const privileged =
      auth.user.role === "OFFICER" ||
      auth.user.role === "ADMIN";

    const where: Prisma.SightingReportWhereInput = {};

    if (!privileged) {
      where.reporterId = auth.user.id;
    }

    if (status) {
      where.status = status;
    }

    const [reports, total] = await Promise.all([
      prisma.sightingReport.findMany({
        where,
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        skip: (page - 1) * limit,
        take: limit,
        ...(privileged
          ? {
              include: {
                analyses: {
                  orderBy: { createdAt: "desc" },
                  take: 3,
                },
              },
            }
          : {}),
      }),

      prisma.sightingReport.count({ where }),
    ]);

    const metaMap = privileged && reports.length > 0
      ? await listOpsMetadataByKind("report", reports.map((r) => r.id)).catch(() => new Map())
      : new Map();

    const enrichedReports = reports.map((r) => ({
      ...r,
      ...(metaMap.get(r.id) ? { opsMetadata: metaMap.get(r.id) } : {}),
    }));

    return NextResponse.json(
      {
        success: true,
        reports: enrichedReports,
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
    console.error("[LIST REPORTS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
