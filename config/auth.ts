export const IS_PRODUCTION_BUILD = process.env.NODE_ENV === "production";

/**
 * Development-only Demo Authentication toggle.
 * Disabled by default and strictly barred in production builds.
 */
export const IS_DEMO_AUTH_ENABLED =
  !IS_PRODUCTION_BUILD &&
  process.env.NEXT_PUBLIC_ENABLE_DEMO_AUTH === "true";

export const AUTH_ROUTES = {
  root: "/",
  login: "/login",
  register: "/register",
} as const;

export const DEMO_SESSION_STORAGE_KEY = "gs_dev_demo_session_v1";
