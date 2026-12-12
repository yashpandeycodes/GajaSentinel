
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/generated/prisma/enums";

export const COOKIE_NAME = "gaja_session";
export const SESSION_DURATION = 60 * 60 * 8;

function getSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Invalid JWT_SECRET");
  }

  return new TextEncoder().encode(secret);
}

export async function createToken(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer("gajasentinel")
    .setAudience("gajasentinel-web")
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(getSecret());
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) return null;

  let userId: string;

  try {
    const { payload } = await jwtVerify(
      token,
      getSecret(),
      {
        algorithms: ["HS256"],
        issuer: "gajasentinel",
        audience: "gajasentinel-web",
      }
    );

    if (!payload.sub) return null;

    userId = payload.sub;
  } catch {
    return null;
  }

  return prisma.user.findFirst({
    where: {
      id: userId,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  });
}

export function hasRole(
  user: { role: Role },
  allowedRoles: Role[]
) {
  return allowedRoles.includes(user.role);
}

export async function setSession(userId: string) {
  const token = await createToken(userId);
  const cookieStore = await cookies();

  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
