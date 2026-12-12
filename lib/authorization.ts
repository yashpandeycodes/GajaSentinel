
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import type { Role } from "@/generated/prisma/enums";

export async function requireAuth(allowedRoles?: Role[]) {
  const user = await getCurrentUser();

  if (!user) {
    return {
      authorized: false as const,
      response: NextResponse.json(
        {
          success: false,
          message: "Unauthorized",
        },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      authorized: false as const,
      response: NextResponse.json(
        {
          success: false,
          message: "Forbidden",
        },
        { status: 403 }
      ),
    };
  }

  return {
    authorized: true as const,
    user,
  };
}
