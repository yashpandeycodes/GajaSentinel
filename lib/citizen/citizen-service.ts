import { IS_DEMO_AUTH_ENABLED } from "@/config/auth";
import type { AuthSession } from "@/types";
import { ApiCitizenAdapter } from "./api-citizen-adapter";
import type { CitizenReportingAdapter } from "./contracts";
import { DemoCitizenAdapter } from "./demo-citizen-adapter";

const apiCitizenAdapter = new ApiCitizenAdapter();
const demoCitizenAdapter = new DemoCitizenAdapter();

/**
 * Resolves the active citizen reporting adapter.
 * Mock submission is permitted ONLY when IS_DEMO_AUTH_ENABLED is true
 * AND the active session is an explicit demo session.
 */
export function getCitizenReportingAdapter(
  session: AuthSession | null,
): CitizenReportingAdapter {
  if (IS_DEMO_AUTH_ENABLED && session?.isDemo) {
    return demoCitizenAdapter;
  }
  return apiCitizenAdapter;
}
