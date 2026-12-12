import { z } from "zod";
import type {
  JsonSchemaObject,
  ProviderToolDefinition,
} from "../providers/types";

export interface ToolDefinition<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  inputSchema: z.ZodType<TInput>;
  outputSchema: z.ZodType<TOutput>;
  execute(input: TInput): Promise<TOutput>;
}

export type ToolErrorCode =
  | "UNKNOWN_TOOL"
  | "INVALID_INPUT"
  | "INVALID_OUTPUT"
  | "EXECUTION_ERROR";

export type ToolExecutionResult =
  | {
      ok: true;
      toolName: string;
      output: unknown;
    }
  | {
      ok: false;
      toolName: string;
      error: {
        code: ToolErrorCode;
        message: string;
        details?: unknown;
      };
    };

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition<unknown, unknown>>();

  register<TInput, TOutput>(tool: ToolDefinition<TInput, TOutput>): this {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool "${tool.name}" is already registered.`);
    }
    this.tools.set(tool.name, tool as ToolDefinition<unknown, unknown>);
    return this;
  }

  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  listToolNames(): string[] {
    return Array.from(this.tools.keys());
  }

  listProviderTools(): ProviderToolDefinition[] {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersSchema: z.toJSONSchema(tool.inputSchema) as JsonSchemaObject,
    }));
  }

  async executeTool(
    name: string,
    rawArgs: unknown,
  ): Promise<ToolExecutionResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return {
        ok: false,
        toolName: name,
        error: {
          code: "UNKNOWN_TOOL",
          message: `Tool "${name}" is not registered.`,
        },
      };
    }

    const parsedInput = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsedInput.success) {
      return {
        ok: false,
        toolName: name,
        error: {
          code: "INVALID_INPUT",
          message: `Invalid input arguments for tool "${name}".`,
          details: parsedInput.error.issues,
        },
      };
    }

    let rawOutput: unknown;
    try {
      rawOutput = await tool.execute(parsedInput.data);
    } catch (err) {
      return {
        ok: false,
        toolName: name,
        error: {
          code: "EXECUTION_ERROR",
          message:
            err instanceof Error
              ? err.message
              : `Unexpected error executing tool "${name}".`,
        },
      };
    }

    const parsedOutput = tool.outputSchema.safeParse(rawOutput);
    if (!parsedOutput.success) {
      return {
        ok: false,
        toolName: name,
        error: {
          code: "INVALID_OUTPUT",
          message: `Tool "${name}" produced output failing schema validation.`,
          details: parsedOutput.error.issues,
        },
      };
    }

    return {
      ok: true,
      toolName: name,
      output: parsedOutput.data,
    };
  }
}

export function createToolRegistry(
  tools: ToolDefinition<unknown, unknown>[] = [],
): ToolRegistry {
  const registry = new ToolRegistry();
  for (const tool of tools) {
    registry.register(tool);
  }
  return registry;
}
