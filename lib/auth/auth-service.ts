import { IS_DEMO_AUTH_ENABLED } from "@/config/auth";
import { getDashboardPathForRole } from "@/config/roles";
import type { AuthSession, UserRole } from "@/types";
import { ApiAuthAdapter } from "./api-auth-adapter";
import type { AuthAdapter } from "./contracts";
import { DemoAuthAdapter } from "./demo-auth-adapter";

const apiAdapter = new ApiAuthAdapter();
const demoAdapter = new DemoAuthAdapter();

export function getAuthAdapter(): AuthAdapter {
  return IS_DEMO_AUTH_ENABLED ? demoAdapter : apiAdapter;
}

export function getDemoAdapterIfEnabled(): DemoAuthAdapter | null {
  return IS_DEMO_AUTH_ENABLED ? demoAdapter : null;
}

export function isSessionExpired(session: AuthSession | null): boolean {
  if (!session?.expiresAt) return false;
  const expiryMs = Date.parse(session.expiresAt);
  if (Number.isNaN(expiryMs)) return false;
  return expiryMs <= Date.now();
}

export function resolvePostAuthDestination(role: UserRole): string {
  return getDashboardPathForRole(role);
}
