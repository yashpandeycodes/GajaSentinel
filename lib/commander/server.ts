import type { OperationalDataPort } from "./ports/operational-data";
import {
  createCommanderOrchestrator,
  type CommanderOrchestrator,
} from "./orchestrator";
import { createGeminiProvider } from "./providers/gemini-provider";
import type { ToolRegistry } from "./tools/registry";

export {
  DEFAULT_GEMINI_MODEL,
  getCommanderConfig,
  getValidatedGeminiConfig,
  type CommanderConfig,
  type GeminiConfig,
} from "./config";

export {
  GeminiProvider,
  createGeminiProvider,
} from "./providers/gemini-provider";

export { COMMANDER_SYSTEM_INSTRUCTION } from "./prompts/system";

export {
  CommanderNotConfiguredError,
  createCommanderRuntime,
  getCommanderRuntime,
  setCommanderRuntimeForTesting,
  type CommanderServerRuntime,
} from "./runtime";

/**
 * Convenience factory for creating a server-side Gemini-backed Commander orchestrator.
 */
export function createGeminiCommander(params: {
  operationalData: OperationalDataPort;
  toolRegistry?: ToolRegistry;
  maxToolRounds?: number;
}): CommanderOrchestrator {
  return createCommanderOrchestrator({
    provider: createGeminiProvider(),
    operationalData: params.operationalData,
    toolRegistry: params.toolRegistry,
    maxToolRounds: params.maxToolRounds,
  });
}
