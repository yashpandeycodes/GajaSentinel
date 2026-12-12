import { createLiveOperationalDataAdapter } from "./adapters/live-operational-data-adapter";
import { createMockOperationalDataAdapter } from "./adapters/mock/operational-data-adapter";
import { createMockRecommendationStoreAdapter } from "./adapters/mock/recommendation-store-adapter";
import { getCommanderConfig } from "./config";
import {
  createCommanderOrchestrator,
  type CommanderOrchestrator,
} from "./orchestrator";
import type { OperationalDataPort } from "./ports/operational-data";
import type { RecommendationStorePort } from "./ports/recommendation-store";
import { createGeminiProvider } from "./providers/gemini-provider";
import type { AIProvider } from "./providers/types";

export class CommanderNotConfiguredError extends Error {
  constructor(
    message = "GEMINI_API_KEY is not configured on the server. Set it in .env.local to enable AI Commander evaluation.",
  ) {
    super(message);
    this.name = "CommanderNotConfiguredError";
  }
}

export interface CommanderServerRuntime {
  readonly operationalData: OperationalDataPort;
  readonly recommendationStore: RecommendationStorePort;
  getOrchestrator(): CommanderOrchestrator;
}

function assertServerSide(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "Commander server runtime is server-side only and must not be imported in client code.",
    );
  }
}

export function createCommanderRuntime(options?: {
  providerOverride?: AIProvider;
  useLiveData?: boolean;
}): CommanderServerRuntime {
  assertServerSide();

  const operationalData = options?.useLiveData
    ? createLiveOperationalDataAdapter()
    : createMockOperationalDataAdapter();
  const recommendationStore = createMockRecommendationStoreAdapter();
  let cachedOrchestrator: CommanderOrchestrator | null = null;

  return {
    operationalData,
    recommendationStore,
    getOrchestrator() {
      if (cachedOrchestrator) {
        return cachedOrchestrator;
      }

      if (options?.providerOverride) {
        cachedOrchestrator = createCommanderOrchestrator({
          provider: options.providerOverride,
          operationalData,
        });
        return cachedOrchestrator;
      }

      const cfg = getCommanderConfig();
      if (!cfg.gemini.apiKeyConfigured) {
        throw new CommanderNotConfiguredError();
      }

      cachedOrchestrator = createCommanderOrchestrator({
        provider: createGeminiProvider(),
        operationalData,
      });
      return cachedOrchestrator;
    },
  };
}

let sharedRuntime: CommanderServerRuntime | null = null;

/**
 * Returns the shared server-side Commander runtime (reusing the Gemini client
 * and in-memory mock adapters across requests).
 */
export function getCommanderRuntime(): CommanderServerRuntime {
  assertServerSide();
  if (!sharedRuntime) {
    sharedRuntime = createCommanderRuntime({
      useLiveData: Boolean(process.env.DATABASE_URL?.trim()),
    });
  }
  return sharedRuntime;
}

/**
 * Replaces or resets the shared runtime for isolated API verification tests.
 */
export function setCommanderRuntimeForTesting(
  runtime: CommanderServerRuntime | null,
): void {
  assertServerSide();
  sharedRuntime = runtime;
}
