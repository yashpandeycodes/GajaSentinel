
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import { incidentQuerySchema } from
  "@/lib/validators/incident.validator";

import type { Prisma } from
  "@/generated/prisma/client";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth([
      "OFFICER",
      "ADMIN",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const url = new URL(request.url);

    const result = incidentQuerySchema.safeParse(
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
      riskLevel,
      district,
      search,
    } = result.data;

    const where: Prisma.IncidentWhereInput = {};

    if (status) {
      where.status = status;
    }

    if (riskLevel) {
      where.riskLevel = riskLevel;
    }

    if (district) {
      where.district = {
        equals: district,
        mode: "insensitive",
      };
    }

    if (search) {
      where.OR = [
        {
          title: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          description: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          village: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          district: {
            contains: search,
            mode: "insensitive",
          },
        },
      ];
    }

    const [incidents, total] = await Promise.all([
      prisma.incident.findMany({
        where,

        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],

        skip: (page - 1) * limit,
        take: limit,

        include: {
          verifiedBy: {
            select: {
              id: true,
              name: true,
              role: true,
            },
          },

          _count: {
            select: {
              reports: true,
              assignments: true,
            },
          },
        },
      }),

      prisma.incident.count({ where }),
    ]);

    return NextResponse.json(
      {
        success: true,
        incidents,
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
    console.error("[LIST INCIDENTS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
