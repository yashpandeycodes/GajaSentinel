import { IS_DEMO_AUTH_ENABLED } from "@/config/auth";
import type { AuthSession } from "@/types";
import { ApiOperationsAdapter } from "./api-operations-adapter";
import type { OperationsAdapter } from "./contracts";
import { DemoOperationsAdapter } from "./demo-operations-adapter";

const apiOperationsAdapter = new ApiOperationsAdapter();
const demoOperationsAdapter = new DemoOperationsAdapter();

/**
 * Resolves the active officer operations adapter.
 * Mock mutations and demo data are permitted ONLY when IS_DEMO_AUTH_ENABLED
 * is true AND the active session is an explicit demo session.
 */
export function getOperationsAdapter(
  session: AuthSession | null,
): OperationsAdapter {
  if (IS_DEMO_AUTH_ENABLED && session?.isDemo) {
    return demoOperationsAdapter;
  }
  return apiOperationsAdapter;
}
