
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";

import { responderQuerySchema } from
  "@/lib/validators/responder.validator";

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

    const result = responderQuerySchema.safeParse(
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
      division,
      search,
    } = result.data;

    const where: Prisma.ResponderProfileWhereInput = {
      user: {
        isActive: true,
        role: "RESPONDER",
      },
    };

    if (status) {
      where.status = status;
    }

    if (division) {
      where.division = {
        equals: division,
        mode: "insensitive",
      };
    }

    if (search) {
      where.OR = [
        {
          user: {
            name: {
              contains: search,
              mode: "insensitive",
            },
          },
        },
        {
          designation: {
            contains: search,
            mode: "insensitive",
          },
        },
      ];
    }

    const [responders, total] = await Promise.all([
      prisma.responderProfile.findMany({
        where,

        orderBy: [
          { updatedAt: "desc" },
          { id: "desc" },
        ],

        skip: (page - 1) * limit,
        take: limit,

        include: {
          user: {
            select: {
              id: true,
              name: true,
              role: true,
            },
          },
        },
      }),

      prisma.responderProfile.count({ where }),
    ]);

    return NextResponse.json(
      {
        success: true,
        responders,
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
    console.error("[LIST RESPONDERS ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
