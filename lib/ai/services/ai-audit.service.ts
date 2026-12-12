import crypto from "node:crypto";
import type { Logger } from "pino";
import { createLogger } from "@/src/config/logger";
import { redactSecrets } from "../config";
import {
  InMemoryAIAuditStore,
  type AIAuditRecord,
  type AIAuditStorePort,
} from "../ports/ai-store.port";
import type {
  AIOperationType,
  AIResponse,
  AIServiceRequestContext,
} from "../types";

export interface RecordAuditParams<T> {
  operation: AIOperationType;
  response: AIResponse<T>;
  context?: AIServiceRequestContext;
  requiresHumanApproval?: boolean;
  outputSummary?: string;
}

/**
 * Service 11: AI Audit Service
 * Records lifecycle outcomes, latency, model metadata, and sanitized errors for every AI invocation.
 * Never persists API keys, raw secrets, or mutates operational incident/assignment tables.
 */
export class AIAuditService {
  private readonly store: AIAuditStorePort;
  private readonly logger: Logger;

  constructor(options?: { store?: AIAuditStorePort; logger?: Logger }) {
    this.store = options?.store ?? new InMemoryAIAuditStore();
    this.logger = (options?.logger ?? createLogger()).child({
      component: "ai-audit-service",
    });
  }

  async recordOperation<T>(params: RecordAuditParams<T>): Promise<AIAuditRecord> {
    const { operation, response, context, requiresHumanApproval = true, outputSummary } = params;

    const entry: AIAuditRecord = {
      auditId: `audit-${crypto.randomUUID()}`,
      requestId: response.requestId,
      operation,
      status: response.status,
      model: response.model,
      processingTime: response.processingTime,
      success: response.success,
      ...(response.error
        ? {
            errorCode: response.error.code,
            errorMessage: redactSecrets(response.error.message),
          }
        : {}),
      ...(context?.actorUserId ? { actorUserId: context.actorUserId } : {}),
      ...(context?.actorRole ? { actorRole: context.actorRole } : {}),
      ...(context?.reportId ? { reportId: context.reportId } : {}),
      ...(context?.incidentId ? { incidentId: context.incidentId } : {}),
      ...(context?.divisionId ? { divisionId: context.divisionId } : {}),
      advisoryOnly: true,
      requiresHumanApproval,
      ...(outputSummary ? { outputSummary: redactSecrets(outputSummary).slice(0, 500) } : {}),
      createdAt: new Date().toISOString(),
    };

    try {
      await this.store.record(entry);
    } catch (err) {
      this.logger.warn(
        {
          requestId: entry.requestId,
          operation,
          err: err instanceof Error ? redactSecrets(err.message) : "Unknown audit store error",
        },
        "Failed to persist AI audit record",
      );
    }

    this.logger.info(
      {
        auditId: entry.auditId,
        requestId: entry.requestId,
        operation: entry.operation,
        status: entry.status,
        model: entry.model,
        processingTime: entry.processingTime,
        success: entry.success,
        ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
      },
      "AI operation audited",
    );

    return entry;
  }

  async getAuditTrail(requestId: string): Promise<AIAuditRecord[]> {
    return this.store.listByRequestId(requestId);
  }

  async listRecentAudits(limit = 50): Promise<AIAuditRecord[]> {
    return this.store.listRecent(limit);
  }
}

