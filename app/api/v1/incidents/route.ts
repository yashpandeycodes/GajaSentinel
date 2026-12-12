
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import {
  createOfficerIncidentSchema,
  incidentQuerySchema,
} from "@/lib/validators/incident.validator";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";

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

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(["OFFICER", "ADMIN"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const body = await request.json().catch(() => null);
    const result = createOfficerIncidentSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid incident data",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      title,
      description,
      village,
      district,
      latitude,
      longitude,
      elephantCount,
      riskLevel,
      verifyAtCreation,
    } = result.data;

    const incident = await prisma.incident.create({
      data: {
        title,
        description,
        village: village ?? null,
        district: district ?? null,
        // Default to Odisha central coordinates if officer logged incident without map pin
        latitude: latitude ?? 20.9517,
        longitude: longitude ?? 85.0985,
        elephantCount: elephantCount ?? null,
        riskLevel,
        status: verifyAtCreation ? "VERIFIED" : "OPEN",
        ...(verifyAtCreation
          ? { verifiedById: auth.user.id, verifiedAt: new Date() }
          : {}),
      },
      include: {
        verifiedBy: {
          select: { id: true, name: true, role: true },
        },
        _count: {
          select: { reports: true, assignments: true },
        },
      },
    });

    void publishRealtimeDomainEvent({
      eventName: verifyAtCreation ? "incident:verified" : "incident:created",
      actorUserId: auth.user.id,
      payload: {
        incidentId: incident.id,
        status: incident.status.toLowerCase(),
        verificationStatus: verifyAtCreation ? "verified" : "pending",
        severity:
          incident.riskLevel === "CRITICAL"
            ? "critical"
            : incident.riskLevel === "HIGH"
              ? "high"
              : incident.riskLevel === "LOW"
                ? "low"
                : "medium",
        location: {
          latitude: incident.latitude,
          longitude: incident.longitude,
          isApproximate: false,
        },
        ...(incident.village ? { nearbyVillageNames: [incident.village] } : {}),
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Incident created successfully",
        incident,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[CREATE INCIDENT ERROR]", error);
    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
