import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { setSession } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import {
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_STATE_COOKIE,
} from "@/lib/auth/google-oauth";

interface GoogleTokenResponse {
  access_token?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

function redirectToAuthPage(
  request: Request,
  intent: "login" | "signup",
  error?: string,
) {
  const page = intent === "signup" ? "/register" : "/login";
  const destination = new URL(page, request.url);
  if (error) destination.searchParams.set("google_error", error);

  const response = NextResponse.redirect(destination);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const cookieValue = (await cookies()).get(GOOGLE_OAUTH_STATE_COOKIE)?.value;
  const [storedIntent, storedState] = (cookieValue ?? "").split(":");
  const intent = storedIntent === "signup" ? "signup" : "login";
  const returnedState = requestUrl.searchParams.get("state") ?? "";
  const stateMatches =
    Boolean(storedState) &&
    Boolean(returnedState) &&
    Buffer.byteLength(storedState) === Buffer.byteLength(returnedState) &&
    timingSafeEqual(Buffer.from(storedState), Buffer.from(returnedState));

  if (!stateMatches) {
    return redirectToAuthPage(request, intent, "failed");
  }

  if (requestUrl.searchParams.has("error")) {
    return redirectToAuthPage(
      request,
      intent,
      requestUrl.searchParams.get("error") === "access_denied" ? "cancelled" : "failed",
    );
  }

  const code = requestUrl.searchParams.get("code");
  const config = getGoogleOAuthConfig();
  if (!code || !config) {
    return redirectToAuthPage(request, intent, config ? "failed" : "not_configured");
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });
    const tokenPayload = (await tokenResponse.json().catch(() => null)) as
      | GoogleTokenResponse
      | null;

    if (!tokenResponse.ok || !tokenPayload?.access_token) {
      throw new Error("Google token exchange failed");
    }

    const userInfoResponse = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenPayload.access_token}` },
        cache: "no-store",
      },
    );
    const userInfo = (await userInfoResponse.json().catch(() => null)) as
      | GoogleUserInfo
      | null;
    const email = userInfo?.email?.trim().toLowerCase();

    if (
      !userInfoResponse.ok ||
      !userInfo?.sub ||
      userInfo.email_verified !== true ||
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return redirectToAuthPage(request, intent, "failed");
    }

    let user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      const name = userInfo.name?.trim().slice(0, 120) || email;
      try {
        user = await prisma.user.create({
          data: {
            name,
            email,
            passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
            role: "CITIZEN",
          },
        });
      } catch (error) {
        if (!isPrismaUniqueConstraintError(error)) throw error;
        user = await prisma.user.findUnique({ where: { email } });
      }
    }

    if (!user || !user.isActive || user.role !== "CITIZEN") {
      return redirectToAuthPage(request, intent, "account_restricted");
    }

    await setSession(user.id);
    return NextResponse.redirect(new URL("/citizen/dashboard", request.url));
  } catch (error) {
    console.error("[GOOGLE AUTH ERROR]", error);
    return redirectToAuthPage(request, intent, "failed");
  }
}
