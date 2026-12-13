import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/authorization";
import { hashPassword } from "@/lib/password";
import { recordGovernanceAudit } from "@/lib/pg-operational-store";
import { prisma } from "@/lib/prisma";

const createUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    password: z.string().min(8).max(128),
    role: z.enum(["CITIZEN", "OFFICER", "RESPONDER", "ADMIN"]),
    division: z.string().trim().max(120).optional(),
    designation: z.string().trim().max(120).optional(),
  })
  .strict();

const updateUserSchema = z
  .object({
    userId: z.string().uuid(),
    name: z.string().trim().min(2).max(120).optional(),
    role: z.enum(["CITIZEN", "OFFICER", "RESPONDER", "ADMIN"]).optional(),
    isActive: z.boolean().optional(),
    division: z.string().trim().min(2).max(120).optional(),
    designation: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

function getRealtimeBaseUrl(): string {
  return (
    process.env.REALTIME_INTERNAL_URL?.trim() ||
    process.env.NEXT_PUBLIC_REALTIME_URL?.trim() ||
    "http://localhost:4000"
  ).replace(/\/+$/, "");
}

export async function GET() {
  try {
    const auth = await requireAuth(["ADMIN"]);
    if (!auth.authorized) {
      return auth.response;
    }

    const users = await prisma.user.findMany({
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        responderProfile: {
          select: {
            id: true,
            division: true,
            designation: true,
            status: true,
          },
        },
      },
    });

    let realtimeStatus: {
      reachable: boolean;
      status: string;
      redis?: unknown;
      postgres?: unknown;
    } = {
      reachable: false,
      status: "unavailable",
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const readyRes = await fetch(`${getRealtimeBaseUrl()}/ready`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const readyJson = (await readyRes.json().catch(() => null)) as {
        status?: string;
        redis?: unknown;
        postgres?: unknown;
      } | null;

      realtimeStatus = {
        reachable: true,
        status: readyJson?.status ?? (readyRes.ok ? "ready" : "unavailable"),
        redis: readyJson?.redis,
        postgres: readyJson?.postgres,
      };
    } catch {
      // Realtime server offline
    } finally {
      clearTimeout(timer);
    }

    return NextResponse.json(
      {
        success: true,
        users,
        systemHealth: {
          database: "connected",
          realtime: realtimeStatus,
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          checkedAt: new Date().toISOString(),
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("[ADMIN USERS ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to load admin directory." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid user provisioning payload.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const passwordHash = await hashPassword(parsed.data.password);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: parsed.data.name,
          email,
          passwordHash,
          role: parsed.data.role,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });

      if (parsed.data.role === "RESPONDER") {
        await tx.responderProfile.create({
          data: {
            userId: user.id,
            division: parsed.data.division?.trim() || "Odisha Forest Division",
            designation: parsed.data.designation?.trim() || "Rapid Response Ranger",
            status: "OFF_DUTY",
          },
        });
      }

      return tx.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          responderProfile: {
            select: {
              id: true,
              division: true,
              designation: true,
              status: true,
            },
          },
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "User provisioned successfully.",
        user: created,
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { success: false, message: "An account with this email already exists." },
        { status: 409 },
      );
    }
    console.error("[ADMIN CREATE USER ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to provision user." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid user permission update.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const { userId, name, role, isActive, division, designation } = parsed.data;
  if (userId === auth.user.id) {
    if (role && role !== "ADMIN") {
      return NextResponse.json(
        { success: false, message: "Super Admin cannot demote their own active role." },
        { status: 400 },
      );
    }
    if (isActive === false) {
      return NextResponse.json(
        { success: false, message: "Super Admin cannot suspend their own account." },
        { status: 400 },
      );
    }
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: userId },
        include: { responderProfile: true },
      });
      if (!existing) return null;

      await tx.user.update({
        where: { id: userId },
        data: {
          ...(name ? { name } : {}),
          ...(role ? { role } : {}),
          ...(typeof isActive === "boolean" ? { isActive } : {}),
        },
      });

      const targetRole = role ?? existing.role;
      if (targetRole === "RESPONDER" && (division || designation || !existing.responderProfile)) {
        if (existing.responderProfile) {
          await tx.responderProfile.update({
            where: { userId },
            data: {
              ...(division ? { division } : {}),
              ...(designation ? { designation } : {}),
            },
          });
        } else {
          await tx.responderProfile.create({
            data: {
              userId,
              division: division || "Odisha Forest Division",
              designation: designation || "Rapid Response Ranger",
              status: "OFF_DUTY",
            },
          });
        }
      } else if (existing.responderProfile && (division || designation)) {
        await tx.responderProfile.update({
          where: { userId },
          data: {
            ...(division ? { division } : {}),
            ...(designation ? { designation } : {}),
          },
        });
      }

      return tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          responderProfile: {
            select: {
              id: true,
              division: true,
              designation: true,
              status: true,
            },
          },
        },
      });
    });

    if (!updated) {
      return NextResponse.json(
        { success: false, message: "User not found." },
        { status: 404 },
      );
    }

    await recordGovernanceAudit({
      category: "USER_RBAC",
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "USER_PERMISSIONS_UPDATED",
      targetId: updated.id,
      details: {
        role: updated.role,
        isActive: updated.isActive,
        division: updated.responderProfile?.division ?? null,
      },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "User permissions updated.",
      user: updated,
    });
  } catch (error) {
    console.error("[ADMIN UPDATE USER ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Failed to update user permissions." },
      { status: 500 },
    );
  }
}
