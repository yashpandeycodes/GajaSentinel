import type {
  CorrelationDecisionRecord,
  CorrelationReviewStatus,
} from "../schemas/correlation.schemas";
import type {
  CommanderAuditLogRecord,
  CommanderPlanOfficerDecision,
  ForestCommanderPlanRecord,
  PlanApprovalStatus,
} from "../schemas/forest-commander.schemas";
import type {
  DuplicateReviewStatus,
  HybridDuplicateScreeningOutput,
} from "../schemas/duplicate-screening.schemas";
import type { IncidentSummaryResult } from "../schemas/intelligence.schemas";
import type { UnifiedIncidentIntelligence } from "../schemas/unified-extraction.schemas";
import type { AIErrorCode, AIOperationType, AIProcessingStatus } from "../types";

export interface AIAuditRecord {
  auditId: string;
  requestId: string;
  operation: AIOperationType;
  status: AIProcessingStatus;
  model: string;
  processingTime: number;
  success: boolean;
  errorCode?: AIErrorCode;
  errorMessage?: string;
  actorUserId?: string;
  actorRole?: string;
  reportId?: string;
  incidentId?: string;
  divisionId?: string;
  advisoryOnly: true;
  requiresHumanApproval: boolean;
  outputSummary?: string;
  createdAt: string;
}

export interface AIAnalysisRecordInput {
  reportId: string;
  modelName: string;
  status: AIProcessingStatus;
  elephantDetected?: boolean | null;
  elephantCount?: number | null;
  confidence?: number | null;
  riskLevel?: "UNKNOWN" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null;
  summary?: string | null;
  observations?: Record<string, unknown> | unknown[] | null;
  rawResponse?: Record<string, unknown> | null;
  errorMessage?: string | null;
  requiresHumanVerification: true;
  completedAt?: Date | null;
}

export interface AIAnalysisRecord extends AIAnalysisRecordInput {
  id: string;
  createdAt: Date;
}

/**
 * Dedicated write port for AI audit logs. Strictly separated from verified incident tables.
 */
export interface AIAuditStorePort {
  record(entry: AIAuditRecord): Promise<void>;
  listByRequestId(requestId: string): Promise<AIAuditRecord[]>;
  listRecent(limit?: number): Promise<AIAuditRecord[]>;
}

/**
 * Dedicated write port for AI analysis records (e.g., Prisma `AIAnalysis` table).
 * Never mutates `SightingReport`, `Incident`, `Assignment`, or `Notification`.
 */
export interface AIAnalysisStorePort {
  saveAnalysis(input: AIAnalysisRecordInput): Promise<AIAnalysisRecord>;
  listByReportId(reportId: string): Promise<AIAnalysisRecord[]>;
}

export class InMemoryAIAuditStore implements AIAuditStorePort {
  private readonly records: AIAuditRecord[] = [];

  async record(entry: AIAuditRecord): Promise<void> {
    this.records.push(structuredClone(entry));
    if (this.records.length > 1000) {
      this.records.shift();
    }
  }

  async listByRequestId(requestId: string): Promise<AIAuditRecord[]> {
    return this.records
      .filter((r) => r.requestId === requestId)
      .map((r) => structuredClone(r));
  }

  async listRecent(limit = 50): Promise<AIAuditRecord[]> {
    return this.records
      .slice(-Math.max(1, limit))
      .reverse()
      .map((r) => structuredClone(r));
  }
}

export class InMemoryAIAnalysisStore implements AIAnalysisStorePort {
  private readonly records: AIAnalysisRecord[] = [];
  private seq = 0;

  async saveAnalysis(input: AIAnalysisRecordInput): Promise<AIAnalysisRecord> {
    if (input.requiresHumanVerification !== true) {
      throw new Error("AIAnalysis records must enforce requiresHumanVerification=true.");
    }
    this.seq += 1;
    const saved: AIAnalysisRecord = {
      ...structuredClone(input),
      id: `aia-mem-${this.seq}`,
      createdAt: new Date(),
    };
    this.records.push(saved);
    return structuredClone(saved);
  }

  async listByReportId(reportId: string): Promise<AIAnalysisRecord[]> {
    return this.records
      .filter((r) => r.reportId === reportId)
      .map((r) => structuredClone(r));
  }
}

/**
 * Separate persistence contract for Unified Multimodal Incident Intelligence objects.
 * Never alters original `SightingReport` or verified `Incident` records.
 */
export interface UnifiedExtractionStorePort {
  saveExtraction(record: UnifiedIncidentIntelligence): Promise<void>;
  getByExtractionId(
    extractionId: string,
  ): Promise<UnifiedIncidentIntelligence | null>;
  listByReportId(reportId: string): Promise<UnifiedIncidentIntelligence[]>;
  listByIncidentId(incidentId: string): Promise<UnifiedIncidentIntelligence[]>;
}

export class InMemoryUnifiedExtractionStore
  implements UnifiedExtractionStorePort
{
  private readonly records = new Map<string, UnifiedIncidentIntelligence>();

  async saveExtraction(record: UnifiedIncidentIntelligence): Promise<void> {
    this.records.set(record.extractionId, structuredClone(record));
  }

  async getByExtractionId(
    extractionId: string,
  ): Promise<UnifiedIncidentIntelligence | null> {
    const found = this.records.get(extractionId);
    return found ? structuredClone(found) : null;
  }

  async listByReportId(
    reportId: string,
  ): Promise<UnifiedIncidentIntelligence[]> {
    return Array.from(this.records.values())
      .filter((r) => r.reportId === reportId)
      .sort((a, b) => b.extractedAt.localeCompare(a.extractedAt))
      .map((r) => structuredClone(r));
  }

  async listByIncidentId(
    incidentId: string,
  ): Promise<UnifiedIncidentIntelligence[]> {
    return Array.from(this.records.values())
      .filter((r) => r.incidentId === incidentId)
      .sort((a, b) => b.extractedAt.localeCompare(a.extractedAt))
      .map((r) => structuredClone(r));
  }
}

/**
 * Persistence contract for Hybrid Duplicate Screening results & officer review decisions.
 */
export interface DuplicateScreeningStorePort {
  saveScreening(record: HybridDuplicateScreeningOutput): Promise<void>;
  getByScreeningId(
    screeningId: string,
  ): Promise<HybridDuplicateScreeningOutput | null>;
  listByReportId(reportId: string): Promise<HybridDuplicateScreeningOutput[]>;
  listByEvidenceId(
    evidenceId: string,
  ): Promise<HybridDuplicateScreeningOutput[]>;
  updateReview(params: {
    screeningId: string;
    reviewStatus: DuplicateReviewStatus;
    reviewedByOfficerId: string;
    reviewNotes?: string;
    reviewedAt: string;
  }): Promise<HybridDuplicateScreeningOutput | null>;
}

export class InMemoryDuplicateScreeningStore
  implements DuplicateScreeningStorePort
{
  private readonly records = new Map<string, HybridDuplicateScreeningOutput>();

  async saveScreening(record: HybridDuplicateScreeningOutput): Promise<void> {
    this.records.set(record.screeningId, structuredClone(record));
  }

  async getByScreeningId(
    screeningId: string,
  ): Promise<HybridDuplicateScreeningOutput | null> {
    const found = this.records.get(screeningId);
    return found ? structuredClone(found) : null;
  }

  async listByReportId(
    reportId: string,
  ): Promise<HybridDuplicateScreeningOutput[]> {
    return Array.from(this.records.values())
      .filter((r) => r.reportId === reportId)
      .sort((a, b) => b.screenedAt.localeCompare(a.screenedAt))
      .map((r) => structuredClone(r));
  }

  async listByEvidenceId(
    evidenceId: string,
  ): Promise<HybridDuplicateScreeningOutput[]> {
    return Array.from(this.records.values())
      .filter((r) => r.targetEvidenceId === evidenceId)
      .sort((a, b) => b.screenedAt.localeCompare(a.screenedAt))
      .map((r) => structuredClone(r));
  }

  async updateReview(params: {
    screeningId: string;
    reviewStatus: DuplicateReviewStatus;
    reviewedByOfficerId: string;
    reviewNotes?: string;
    reviewedAt: string;
  }): Promise<HybridDuplicateScreeningOutput | null> {
    const existing = this.records.get(params.screeningId);
    if (!existing) return null;
    const updated: HybridDuplicateScreeningOutput = {
      ...structuredClone(existing),
      reviewStatus: params.reviewStatus,
      reviewedByOfficerId: params.reviewedByOfficerId,
      reviewNotes: params.reviewNotes,
      reviewedAt: params.reviewedAt,
    };
    this.records.set(params.screeningId, updated);
    return structuredClone(updated);
  }
}

/**
 * Versioned persistence contract for AI Incident Summaries (supports regeneration history).
 */
export interface IncidentSummaryStorePort {
  saveSummary(summary: IncidentSummaryResult): Promise<void>;
  getLatestByIncidentId(incidentId: string): Promise<IncidentSummaryResult | null>;
  listByIncidentId(incidentId: string): Promise<IncidentSummaryResult[]>;
}

export class InMemoryIncidentSummaryStore implements IncidentSummaryStorePort {
  private readonly byIncident = new Map<string, IncidentSummaryResult[]>();

  async saveSummary(summary: IncidentSummaryResult): Promise<void> {
    const existing = this.byIncident.get(summary.incidentId) ?? [];
    existing.push(structuredClone(summary));
    this.byIncident.set(summary.incidentId, existing);
  }

  async getLatestByIncidentId(
    incidentId: string,
  ): Promise<IncidentSummaryResult | null> {
    const list = this.byIncident.get(incidentId);
    if (!list || list.length === 0) return null;
    return structuredClone(list[list.length - 1]!);
  }

  async listByIncidentId(incidentId: string): Promise<IncidentSummaryResult[]> {
    const list = this.byIncident.get(incidentId) ?? [];
    return [...list].reverse().map((s) => structuredClone(s));
  }
}

/**
 * Separate persistence contract for Spatial-Temporal Correlation decisions.
 * Never automatically merges `Incident` or `SightingReport` rows.
 */
export interface CorrelationDecisionStorePort {
  saveDecision(record: CorrelationDecisionRecord): Promise<void>;
  getByCorrelationId(
    correlationId: string,
  ): Promise<CorrelationDecisionRecord | null>;
  listByReportId(reportId: string): Promise<CorrelationDecisionRecord[]>;
  listByIncidentId(incidentId: string): Promise<CorrelationDecisionRecord[]>;
  updateReview(params: {
    correlationId: string;
    reviewStatus: CorrelationReviewStatus;
    reviewedByOfficerId: string;
    reviewNotes?: string;
    reviewedAt: string;
  }): Promise<CorrelationDecisionRecord | null>;
}

export class InMemoryCorrelationDecisionStore
  implements CorrelationDecisionStorePort
{
  private readonly records = new Map<string, CorrelationDecisionRecord>();

  async saveDecision(record: CorrelationDecisionRecord): Promise<void> {
    this.records.set(record.correlationId, structuredClone(record));
  }

  async getByCorrelationId(
    correlationId: string,
  ): Promise<CorrelationDecisionRecord | null> {
    const found = this.records.get(correlationId);
    return found ? structuredClone(found) : null;
  }

  async listByReportId(reportId: string): Promise<CorrelationDecisionRecord[]> {
    return Array.from(this.records.values())
      .filter(
        (r) =>
          r.targetReportId === reportId || r.relatedReportIds.includes(reportId),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => structuredClone(r));
  }

  async listByIncidentId(
    incidentId: string,
  ): Promise<CorrelationDecisionRecord[]> {
    return Array.from(this.records.values())
      .filter((r) => r.candidateIncidentId === incidentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => structuredClone(r));
  }

  async updateReview(params: {
    correlationId: string;
    reviewStatus: CorrelationReviewStatus;
    reviewedByOfficerId: string;
    reviewNotes?: string;
    reviewedAt: string;
  }): Promise<CorrelationDecisionRecord | null> {
    const existing = this.records.get(params.correlationId);
    if (!existing) return null;
    const updated: CorrelationDecisionRecord = {
      ...structuredClone(existing),
      reviewStatus: params.reviewStatus,
      reviewedByOfficerId: params.reviewedByOfficerId,
      reviewNotes: params.reviewNotes,
      reviewedAt: params.reviewedAt,
    };
    this.records.set(params.correlationId, updated);
    return structuredClone(updated);
  }
}

/**
 * Separate persistence contract for Forest Intelligence Commander plans,
 * officer decisions, and Commander audit records.
 */
export interface ForestCommanderStorePort {
  savePlan(plan: ForestCommanderPlanRecord): Promise<void>;
  getPlanById(planId: string): Promise<ForestCommanderPlanRecord | null>;
  listPlansByIncident(incidentId: string): Promise<ForestCommanderPlanRecord[]>;
  listActivePlans(divisionId?: string): Promise<ForestCommanderPlanRecord[]>;
  updatePlanStatus(params: {
    planId: string;
    approvalStatus: PlanApprovalStatus;
    supersededByPlanId?: string;
    updatedAt: string;
  }): Promise<ForestCommanderPlanRecord | null>;
  saveOfficerDecision(decision: CommanderPlanOfficerDecision): Promise<void>;
  listDecisionsByPlan(planId: string): Promise<CommanderPlanOfficerDecision[]>;
  listDecisionsByIncident(incidentId: string): Promise<CommanderPlanOfficerDecision[]>;
  saveCommanderAudit(entry: CommanderAuditLogRecord): Promise<void>;
  listCommanderAudits(incidentId?: string): Promise<CommanderAuditLogRecord[]>;
}

export class InMemoryForestCommanderStore implements ForestCommanderStorePort {
  private readonly plans = new Map<string, ForestCommanderPlanRecord>();
  private readonly decisions: CommanderPlanOfficerDecision[] = [];
  private readonly audits = new Map<string, CommanderAuditLogRecord>();

  async savePlan(plan: ForestCommanderPlanRecord): Promise<void> {
    this.plans.set(plan.planId, structuredClone(plan));
  }

  async getPlanById(planId: string): Promise<ForestCommanderPlanRecord | null> {
    const found = this.plans.get(planId);
    return found ? structuredClone(found) : null;
  }

  async listPlansByIncident(incidentId: string): Promise<ForestCommanderPlanRecord[]> {
    return Array.from(this.plans.values())
      .filter((p) => p.incidentId === incidentId)
      .sort((a, b) => b.planVersion - a.planVersion)
      .map((p) => structuredClone(p));
  }

  async listActivePlans(divisionId?: string): Promise<ForestCommanderPlanRecord[]> {
    return Array.from(this.plans.values())
      .filter(
        (p) =>
          (!divisionId || p.divisionId === divisionId) &&
          p.approvalStatus !== "SUPERSEDED" &&
          p.approvalStatus !== "REJECTED",
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => structuredClone(p));
  }

  async updatePlanStatus(params: {
    planId: string;
    approvalStatus: PlanApprovalStatus;
    supersededByPlanId?: string;
    updatedAt: string;
  }): Promise<ForestCommanderPlanRecord | null> {
    const existing = this.plans.get(params.planId);
    if (!existing) return null;
    const updated: ForestCommanderPlanRecord = {
      ...structuredClone(existing),
      approvalStatus: params.approvalStatus,
      ...(params.supersededByPlanId
        ? { supersededByPlanId: params.supersededByPlanId }
        : {}),
      updatedAt: params.updatedAt,
    };
    this.plans.set(params.planId, updated);
    return structuredClone(updated);
  }

  async saveOfficerDecision(
    decision: CommanderPlanOfficerDecision,
  ): Promise<void> {
    this.decisions.push(structuredClone(decision));
  }

  async listDecisionsByPlan(
    planId: string,
  ): Promise<CommanderPlanOfficerDecision[]> {
    return this.decisions
      .filter((d) => d.planId === planId)
      .map((d) => structuredClone(d));
  }

  async listDecisionsByIncident(
    incidentId: string,
  ): Promise<CommanderPlanOfficerDecision[]> {
    return this.decisions
      .filter((d) => d.incidentId === incidentId)
      .map((d) => structuredClone(d));
  }

  async saveCommanderAudit(entry: CommanderAuditLogRecord): Promise<void> {
    this.audits.set(entry.planId, structuredClone(entry));
  }

  async listCommanderAudits(
    incidentId?: string,
  ): Promise<CommanderAuditLogRecord[]> {
    return Array.from(this.audits.values())
      .filter((a) => !incidentId || a.incidentId === incidentId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((a) => structuredClone(a));
  }
}

