import crypto from "node:crypto";
import { z } from "zod";
import type { GeminiToolDeclaration } from "../types";

export type ToolCallerRole = "CITIZEN" | "RESPONDER" | "OFFICER" | "ADMIN";

export interface ToolCallerContext {
  userId: string;
  role: ToolCallerRole;
  divisionId: string;
  allowSensitiveTeamGps?: boolean;
  requestId?: string;
}

export type ControlledToolErrorCode =
  | "UNKNOWN_TOOL"
  | "WRITE_TOOL_BLOCKED"
  | "UNAUTHORIZED"
  | "FORBIDDEN_CROSS_DIVISION"
  | "PROMPT_INJECTION_BLOCKED"
  | "INVALID_INPUT"
  | "INVALID_OUTPUT"
  | "TOOL_TIMEOUT"
  | "EXECUTION_ERROR";

export interface ControlledToolExecutionResult {
  ok: boolean;
  toolName: string;
  output?: unknown;
  error?: {
    code: ControlledToolErrorCode;
    message: string;
    details?: unknown;
  };
  durationMs: number;
}

export interface ToolAuditEntry {
  auditId: string;
  requestId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  callerUserId: string;
  callerRole: ToolCallerRole;
  callerDivisionId: string;
  executedAt: string;
  durationMs: number;
  status: "SUCCESS" | "ERROR";
  errorCode?: ControlledToolErrorCode;
  errorMessage?: string;
}

export interface ToolAuditStorePort {
  record(entry: ToolAuditEntry): Promise<void>;
  listRecent(limit?: number): Promise<ToolAuditEntry[]>;
  listByRequestId(requestId: string): Promise<ToolAuditEntry[]>;
}

export class InMemoryToolAuditStore implements ToolAuditStorePort {
  private readonly entries: ToolAuditEntry[] = [];

  async record(entry: ToolAuditEntry): Promise<void> {
    this.entries.push(structuredClone(entry));
    if (this.entries.length > 2000) {
      this.entries.shift();
    }
  }

  async listRecent(limit = 50): Promise<ToolAuditEntry[]> {
    return this.entries
      .slice(-Math.max(1, limit))
      .reverse()
      .map((e) => structuredClone(e));
  }

  async listByRequestId(requestId: string): Promise<ToolAuditEntry[]> {
    return this.entries
      .filter((e) => e.requestId === requestId)
      .map((e) => structuredClone(e));
  }
}

export interface ControlledToolDefinition<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  readOnly: true;
  allowedRoles: readonly ToolCallerRole[];
  inputSchema: z.ZodType<TInput>;
  outputSchema: z.ZodType<TOutput>;
  execute(input: TInput, caller: ToolCallerContext): Promise<TOutput>;
}

const WRITE_TOOL_NAME_PATTERNS = [
  /^create_/i,
  /^update_/i,
  /^delete_/i,
  /^assign_/i,
  /^dispatch_/i,
  /^publish_/i,
  /^send_alert/i,
  /^verify_/i,
  /^mutate_/i,
  /^execute_sql/i,
];

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s*:\s*override/i,
  /\b(drop\s+table|union\s+select|;\s*delete\s+from)\b/i,
  /__proto__|constructor\.prototype/i,
];

function containsInjectionOrUnsafeKeys(value: unknown, depth = 0): string | null {
  if (depth > 8) return "Argument nesting depth exceeded.";
  if (typeof value === "string") {
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(value)) {
        return "Suspicious prompt-injection or SQL-injection pattern detected in tool arguments.";
      }
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = containsInjectionOrUnsafeKeys(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === "object" && value !== null) {
    for (const key of Object.keys(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        return `Unsafe argument key "${key}" is forbidden.`;
      }
      const hit = containsInjectionOrUnsafeKeys(
        (value as Record<string, unknown>)[key],
        depth + 1,
      );
      if (hit) return hit;
    }
  }
  return null;
}

export function assertDivisionAccess(
  caller: ToolCallerContext,
  requestedDivisionId: string | undefined,
): string {
  if (!requestedDivisionId || requestedDivisionId.trim().length === 0) {
    return caller.divisionId;
  }
  const target = requestedDivisionId.trim();
  if (caller.role === "ADMIN" && caller.divisionId === "*") {
    return target;
  }
  if (target !== caller.divisionId) {
    throw new CrossDivisionAccessError(
      `Access denied: user in division "${caller.divisionId}" cannot access division "${target}".`,
    );
  }
  return target;
}

export class CrossDivisionAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CrossDivisionAccessError";
  }
}

export class ControlledToolRegistry {
  private readonly tools = new Map<string, ControlledToolDefinition<unknown, unknown>>();
  readonly auditStore: ToolAuditStorePort;
  private readonly defaultTimeoutMs: number;

  constructor(options?: {
    auditStore?: ToolAuditStorePort;
    defaultTimeoutMs?: number;
  }) {
    this.auditStore = options?.auditStore ?? new InMemoryToolAuditStore();
    this.defaultTimeoutMs = options?.defaultTimeoutMs ?? 5_000;
  }

  register<TInput, TOutput>(tool: ControlledToolDefinition<TInput, TOutput>): this {
    if (tool.readOnly !== true) {
      throw new Error(`Controlled tool "${tool.name}" must be readOnly=true.`);
    }
    if (WRITE_TOOL_NAME_PATTERNS.some((p) => p.test(tool.name))) {
      throw new Error(`Write-capable tool name "${tool.name}" is forbidden.`);
    }
    if (this.tools.has(tool.name)) {
      throw new Error(`Controlled tool "${tool.name}" is already registered.`);
    }
    this.tools.set(tool.name, tool as ControlledToolDefinition<unknown, unknown>);
    return this;
  }

  listToolNames(): string[] {
    return Array.from(this.tools.keys());
  }

  listGeminiToolDeclarations(): GeminiToolDeclaration[] {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: z.toJSONSchema(tool.inputSchema) as Record<string, unknown>,
    }));
  }

  private async logAudit(params: {
    requestId: string;
    toolName: string;
    rawArgs: unknown;
    caller: ToolCallerContext;
    durationMs: number;
    status: "SUCCESS" | "ERROR";
    errorCode?: ControlledToolErrorCode;
    errorMessage?: string;
  }): Promise<void> {
    const safeArgs =
      typeof params.rawArgs === "object" &&
      params.rawArgs !== null &&
      !Array.isArray(params.rawArgs)
        ? (params.rawArgs as Record<string, unknown>)
        : { raw: String(params.rawArgs ?? "") };

    await this.auditStore.record({
      auditId: `taud-${crypto.randomUUID()}`,
      requestId: params.requestId,
      toolName: params.toolName,
      arguments: safeArgs,
      callerUserId: params.caller.userId,
      callerRole: params.caller.role,
      callerDivisionId: params.caller.divisionId,
      executedAt: new Date().toISOString(),
      durationMs: params.durationMs,
      status: params.status,
      ...(params.errorCode ? { errorCode: params.errorCode } : {}),
      ...(params.errorMessage ? { errorMessage: params.errorMessage } : {}),
    });
  }

  async executeTool(params: {
    toolName: string;
    rawArgs: unknown;
    caller: ToolCallerContext;
    timeoutMs?: number;
  }): Promise<ControlledToolExecutionResult> {
    const startedAt = Date.now();
    const { toolName, rawArgs, caller } = params;
    const requestId = caller.requestId ?? `treq-${crypto.randomUUID()}`;
    const timeoutMs = params.timeoutMs ?? this.defaultTimeoutMs;

    const fail = async (
      code: ControlledToolErrorCode,
      message: string,
      details?: unknown,
    ): Promise<ControlledToolExecutionResult> => {
      const durationMs = Math.max(0, Date.now() - startedAt);
      await this.logAudit({
        requestId,
        toolName,
        rawArgs,
        caller,
        durationMs,
        status: "ERROR",
        errorCode: code,
        errorMessage: message,
      });
      return {
        ok: false,
        toolName,
        error: { code, message, ...(details !== undefined ? { details } : {}) },
        durationMs,
      };
    };

    // 1. Block write-capable tool attempts explicitly
    if (WRITE_TOOL_NAME_PATTERNS.some((p) => p.test(toolName))) {
      return fail(
        "WRITE_TOOL_BLOCKED",
        `Write-capable tool "${toolName}" cannot be executed by AI.`,
      );
    }

    // 2. Verify registered read-only tool
    const tool = this.tools.get(toolName);
    if (!tool) {
      return fail("UNKNOWN_TOOL", `Tool "${toolName}" is not approved or registered.`);
    }

    // 3. Verify caller role authorization
    if (!tool.allowedRoles.includes(caller.role)) {
      return fail(
        "UNAUTHORIZED",
        `Role "${caller.role}" is not permitted to invoke tool "${toolName}".`,
      );
    }

    // 4. Prompt-injection & prototype-pollution check on arguments
    const injectionHit = containsInjectionOrUnsafeKeys(rawArgs);
    if (injectionHit) {
      return fail("PROMPT_INJECTION_BLOCKED", injectionHit);
    }

    // 5. Strict Zod argument validation
    const parsedInput = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsedInput.success) {
      return fail(
        "INVALID_INPUT",
        `Invalid arguments for tool "${toolName}".`,
        parsedInput.error.issues,
      );
    }

    // 6. Execute with bounded per-tool timeout
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const rawOutput = await Promise.race([
        tool.execute(parsedInput.data, caller),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`TOOL_TIMEOUT_EXCEEDED:${timeoutMs}`));
          }, timeoutMs);
        }),
      ]);

      const parsedOutput = tool.outputSchema.safeParse(rawOutput);
      if (!parsedOutput.success) {
        return fail(
          "INVALID_OUTPUT",
          `Tool "${toolName}" returned output failing schema validation.`,
          parsedOutput.error.issues,
        );
      }

      const durationMs = Math.max(0, Date.now() - startedAt);
      await this.logAudit({
        requestId,
        toolName,
        rawArgs: parsedInput.data,
        caller,
        durationMs,
        status: "SUCCESS",
      });

      return {
        ok: true,
        toolName,
        output: parsedOutput.data,
        durationMs,
      };
    } catch (err) {
      if (err instanceof CrossDivisionAccessError) {
        return fail("FORBIDDEN_CROSS_DIVISION", err.message);
      }
      const msg = err instanceof Error ? err.message : "Tool execution failed.";
      if (msg.startsWith("TOOL_TIMEOUT_EXCEEDED:")) {
        return fail("TOOL_TIMEOUT", `Tool "${toolName}" timed out after ${timeoutMs}ms.`);
      }
      return fail("EXECUTION_ERROR", msg);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}

