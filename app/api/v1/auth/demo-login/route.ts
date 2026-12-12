import { NextResponse } from "next/server";
import { z } from "zod";
import { setSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const DEMO_ROLE_EMAILS = {
  CITIZEN: "citizen@gajasentinel.test",
  OFFICER: "officer@gajasentinel.test",
  RESPONDER: "responder@gajasentinel.test",
} as const;

const demoLoginSchema = z
  .object({
    role: z.string().trim().min(1),
  })
  .strict();

/**
 * One-click hackathon judge quick login for non-admin demo roles
 * (`CITIZEN`, `OFFICER`, `RESPONDER`). Admin accounts are deliberately excluded
 * and must always sign in with credentials.
 */
export async function POST(request: Request) {
  try {
    if (process.env.ALLOW_JUDGE_DEMO_LOGIN === "false") {
      return NextResponse.json(
        { success: false, message: "Quick demo login is disabled." },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = demoLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: "Role is required." },
        { status: 400 },
      );
    }

    const normalizedRole = parsed.data.role.toUpperCase();
    if (normalizedRole === "ADMIN") {
      return NextResponse.json(
        {
          success: false,
          message: "Admin quick login is disabled. Sign in with email and password.",
        },
        { status: 403 },
      );
    }

    if (
      normalizedRole !== "CITIZEN" &&
      normalizedRole !== "OFFICER" &&
      normalizedRole !== "RESPONDER"
    ) {
      return NextResponse.json(
        { success: false, message: "Unsupported role for quick demo login." },
        { status: 400 },
      );
    }

    const email = DEMO_ROLE_EMAILS[normalizedRole];
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        {
          success: false,
          message: `Seeded ${normalizedRole} demo account (${email}) is unavailable.`,
        },
        { status: 404 },
      );
    }

    await setSession(user.id);

    return NextResponse.json({
      success: true,
      message: "Quick demo login successful",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("[DEMO LOGIN ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Internal server error" },
      { status: 500 },
    );
  }
}
