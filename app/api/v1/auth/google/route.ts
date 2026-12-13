import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_STATE_COOKIE,
} from "@/lib/auth/google-oauth";

const STATE_COOKIE_MAX_AGE = 10 * 60;

export function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const intent =
    requestUrl.searchParams.get("intent") === "signup" ? "signup" : "login";
  const config = getGoogleOAuthConfig();

  if (!config) {
    const page = intent === "signup" ? "/register" : "/login";
    return NextResponse.redirect(
      new URL(`${page}?google_error=not_configured`, requestUrl),
    );
  }

  const state = randomBytes(32).toString("base64url");
  const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizationUrl.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  }).toString();

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, `${intent}:${state}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: STATE_COOKIE_MAX_AGE,
  });
  return response;
}
