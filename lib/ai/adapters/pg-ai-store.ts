import { Pool } from "pg";
import {
  InMemoryAIAuditStore,
  InMemoryForestCommanderStore,
  type AIAuditRecord,
  type AIAuditStorePort,
  type ForestCommanderStorePort,
} from "../ports/ai-store.port";
import type {
  CommanderAuditLogRecord,
  CommanderPlanOfficerDecision,
  ForestCommanderPlanRecord,
  PlanApprovalStatus,
} from "../schemas/forest-commander.schemas";

const globalForAiPg = globalThis as unknown as {
  aiPgPool?: Pool;
  aiSchemaReady?: Promise<void>;
};

function getAiPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;
  if (globalForAiPg.aiPgPool) return globalForAiPg.aiPgPool;
  const pool = new Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  globalForAiPg.aiPgPool = pool;
  return pool;
}

async function ensureAiTables(pool: Pool): Promise<void> {
  if (!globalForAiPg.aiSchemaReady) {
    globalForAiPg.aiSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS gaja_ai_commander_plans (
          plan_id TEXT PRIMARY KEY,
          division_id TEXT NOT NULL,
          incident_id TEXT NOT NULL,
          plan_version INTEGER NOT NULL,
          approval_status TEXT NOT NULL,
          record_json JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_gaja_ai_plans_incident ON gaja_ai_commander_plans(incident_id, plan_version DESC);
        CREATE INDEX IF NOT EXISTS idx_gaja_ai_plans_division ON gaja_ai_commander_plans(division_id, updated_at DESC);

        CREATE TABLE IF NOT EXISTS gaja_ai_commander_decisions (
          decision_id TEXT PRIMARY KEY,
          plan_id TEXT NOT NULL,
          incident_id TEXT NOT NULL,
          record_json JSONB NOT NULL,
          decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_gaja_ai_dec_plan ON gaja_ai_commander_decisions(plan_id);
        CREATE INDEX IF NOT EXISTS idx_gaja_ai_dec_incident ON gaja_ai_commander_decisions(incident_id);

        CREATE TABLE IF NOT EXISTS gaja_ai_audits (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          request_id TEXT,
          incident_id TEXT,
          record_json JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_gaja_ai_audits_kind_created ON gaja_ai_audits(kind, created_at DESC);
      `);
    })().catch((err) => {
      globalForAiPg.aiSchemaReady = undefined;
      throw err;
    });
  }
  await globalForAiPg.aiSchemaReady;
}

export class PgAIAuditStore implements AIAuditStorePort {
  private readonly fallback = new InMemoryAIAuditStore();

  async record(entry: AIAuditRecord): Promise<void> {
    await this.fallback.record(entry);
    const pool = getAiPool();
    if (!pool) return;
    try {
      await ensureAiTables(pool);
      await pool.query(
        `INSERT INTO gaja_ai_audits (id, kind, request_id, incident_id, record_json, created_at)
         VALUES ($1, 'OPERATION', $2, $3, $4::jsonb, $5::timestamptz)
         ON CONFLICT (id) DO NOTHING`,
        [
          entry.auditId,
          entry.requestId,
          entry.incidentId ?? null,
          JSON.stringify(entry),
          entry.createdAt,
        ],
      );
    } catch {
      // Keep non-fatal fallback in memory
    }
  }

  async listByRequestId(requestId: string): Promise<AIAuditRecord[]> {
    const pool = getAiPool();
    if (!pool) return this.fallback.listByRequestId(requestId);
    try {
      await ensureAiTables(pool);
      const res = await pool.query<{ record_json: AIAuditRecord }>(
        `SELECT record_json FROM gaja_ai_audits WHERE kind = 'OPERATION' AND request_id = $1 ORDER BY created_at DESC`,
        [requestId],
      );
      if (res.rows.length > 0) return res.rows.map((r) => r.record_json);
    } catch {
      // fall through
    }
    return this.fallback.listByRequestId(requestId);
  }

  async listRecent(limit = 50): Promise<AIAuditRecord[]> {
    const pool = getAiPool();
    if (!pool) return this.fallback.listRecent(limit);
    try {
      await ensureAiTables(pool);
      const res = await pool.query<{ record_json: AIAuditRecord }>(
        `SELECT record_json FROM gaja_ai_audits WHERE kind = 'OPERATION' ORDER BY created_at DESC LIMIT $1`,
        [Math.max(1, limit)],
      );
      if (res.rows.length > 0) return res.rows.map((r) => r.record_json);
    } catch {
      // fall through
    }
    return this.fallback.listRecent(limit);
  }
}

export class PgForestCommanderStore implements ForestCommanderStorePort {
  private readonly fallback = new InMemoryForestCommanderStore();

  async savePlan(plan: ForestCommanderPlanRecord): Promise<void> {
    await this.fallback.savePlan(plan);
    const pool = getAiPool();
    if (!pool) return;
    try {
      await ensureAiTables(pool);
      await pool.query(
        `INSERT INTO gaja_ai_commander_plans (plan_id, division_id, incident_id, plan_version, approval_status, record_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz, $8::timestamptz)
         ON CONFLICT (plan_id) DO UPDATE SET
           approval_status = EXCLUDED.approval_status,
           record_json = EXCLUDED.record_json,
           updated_at = EXCLUDED.updated_at`,
        [
          plan.planId,
          plan.divisionId,
          plan.incidentId,
          plan.planVersion,
          plan.approvalStatus,
          JSON.stringify(plan),
          plan.createdAt,
          plan.updatedAt,
        ],
      );
    } catch {
      // non-fatal
    }
  }

  async getPlanById(planId: string): Promise<ForestCommanderPlanRecord | null> {
    const pool = getAiPool();
    if (!pool) return this.fallback.getPlanById(planId);
    try {
      await ensureAiTables(pool);
      const res = await pool.query<{ record_json: ForestCommanderPlanRecord }>(
        `SELECT record_json FROM gaja_ai_commander_plans WHERE plan_id = $1`,
        [planId],
      );
      if (res.rows[0]?.record_json) return res.rows[0].record_json;
    } catch {
      // fall through
    }
    return this.fallback.getPlanById(planId);
  }

  async listPlansByIncident(incidentId: string): Promise<ForestCommanderPlanRecord[]> {
    const pool = getAiPool();
    if (!pool) return this.fallback.listPlansByIncident(incidentId);
    try {
      await ensureAiTables(pool);
      const res = await pool.query<{ record_json: ForestCommanderPlanRecord }>(
        `SELECT record_json FROM gaja_ai_commander_plans WHERE incident_id = $1 ORDER BY plan_version DESC, updated_at DESC`,
        [incidentId],
      );
      if (res.rows.length > 0) return res.rows.map((r) => r.record_json);
    } catch {
      // fall through
    }
    return this.fallback.listPlansByIncident(incidentId);
  }

  async listActivePlans(divisionId?: string): Promise<ForestCommanderPlanRecord[]> {
    const pool = getAiPool();
    if (!pool) return this.fallback.listActivePlans(divisionId);
    try {
      await ensureAiTables(pool);
      const res = divisionId
        ? await pool.query<{ record_json: ForestCommanderPlanRecord }>(
            `SELECT record_json FROM gaja_ai_commander_plans
             WHERE division_id = $1 AND approval_status NOT IN ('SUPERSEDED', 'REJECTED')
             ORDER BY updated_at DESC LIMIT 100`,
            [divisionId],
          )
        : await pool.query<{ record_json: ForestCommanderPlanRecord }>(
            `SELECT record_json FROM gaja_ai_commander_plans
             WHERE approval_status NOT IN ('SUPERSEDED', 'REJECTED')
             ORDER BY updated_at DESC LIMIT 100`,
          );
      if (res.rows.length > 0) return res.rows.map((r) => r.record_json);
    } catch {
      // fall through
    }
    return this.fallback.listActivePlans(divisionId);
  }

  async updatePlanStatus(params: {
    planId: string;
    approvalStatus: PlanApprovalStatus;
    supersededByPlanId?: string;
    updatedAt: string;
  }): Promise<ForestCommanderPlanRecord | null> {
    const memUpdated = await this.fallback.updatePlanStatus(params);
    const pool = getAiPool();
    if (!pool) return memUpdated;
    try {
      await ensureAiTables(pool);
      const existing = await this.getPlanById(params.planId);
      if (!existing) return memUpdated;
      const updated: ForestCommanderPlanRecord = {
        ...existing,
        approvalStatus: params.approvalStatus,
        ...(params.supersededByPlanId ? { supersededByPlanId: params.supersededByPlanId } : {}),
        updatedAt: params.updatedAt,
      };
      await this.savePlan(updated);
      return updated;
    } catch {
      return memUpdated;
    }
  }

  async saveOfficerDecision(decision: CommanderPlanOfficerDecision): Promise<void> {
    await this.fallback.saveOfficerDecision(decision);
    const pool = getAiPool();
    if (!pool) return;
    try {
      await ensureAiTables(pool);
      await pool.query(
        `INSERT INTO gaja_ai_commander_decisions (decision_id, plan_id, incident_id, record_json, decided_at)
         VALUES ($1, $2, $3, $4::jsonb, $5::timestamptz)
         ON CONFLICT (decision_id) DO NOTHING`,
        [
          decision.decisionId,
          decision.planId,
          decision.incidentId,
          JSON.stringify(decision),
          decision.decidedAt,
        ],
      );
    } catch {
      // non-fatal
    }
  }

  async listDecisionsByPlan(planId: string): Promise<CommanderPlanOfficerDecision[]> {
    const pool = getAiPool();
    if (!pool) return this.fallback.listDecisionsByPlan(planId);
    try {
      await ensureAiTables(pool);
      const res = await pool.query<{ record_json: CommanderPlanOfficerDecision }>(
        `SELECT record_json FROM gaja_ai_commander_decisions WHERE plan_id = $1 ORDER BY decided_at DESC`,
        [planId],
      );
      if (res.rows.length > 0) return res.rows.map((r) => r.record_json);
    } catch {
      // fall through
    }
    return this.fallback.listDecisionsByPlan(planId);
  }

  async listDecisionsByIncident(incidentId: string): Promise<CommanderPlanOfficerDecision[]> {
    const pool = getAiPool();
    if (!pool) return this.fallback.listDecisionsByIncident(incidentId);
    try {
      await ensureAiTables(pool);
      const res = await pool.query<{ record_json: CommanderPlanOfficerDecision }>(
        `SELECT record_json FROM gaja_ai_commander_decisions WHERE incident_id = $1 ORDER BY decided_at DESC`,
        [incidentId],
      );
      if (res.rows.length > 0) return res.rows.map((r) => r.record_json);
    } catch {
      // fall through
    }
    return this.fallback.listDecisionsByIncident(incidentId);
  }

  async saveCommanderAudit(entry: CommanderAuditLogRecord): Promise<void> {
    await this.fallback.saveCommanderAudit(entry);
    const pool = getAiPool();
    if (!pool) return;
    try {
      await ensureAiTables(pool);
      await pool.query(
        `INSERT INTO gaja_ai_audits (id, kind, request_id, incident_id, record_json, created_at)
         VALUES ($1, 'COMMANDER', $2, $3, $4::jsonb, $5::timestamptz)
         ON CONFLICT (id) DO UPDATE SET
           record_json = EXCLUDED.record_json,
           created_at = EXCLUDED.created_at`,
        [
          `cmd-${entry.planId}`,
          entry.planId,
          entry.incidentId,
          JSON.stringify(entry),
          entry.updatedAt,
        ],
      );
    } catch {
      // non-fatal
    }
  }

  async listCommanderAudits(incidentId?: string): Promise<CommanderAuditLogRecord[]> {
    const pool = getAiPool();
    if (!pool) return this.fallback.listCommanderAudits(incidentId);
    try {
      await ensureAiTables(pool);
      const res = incidentId
        ? await pool.query<{ record_json: CommanderAuditLogRecord }>(
            `SELECT record_json FROM gaja_ai_audits WHERE kind = 'COMMANDER' AND incident_id = $1 ORDER BY created_at DESC LIMIT 100`,
            [incidentId],
          )
        : await pool.query<{ record_json: CommanderAuditLogRecord }>(
            `SELECT record_json FROM gaja_ai_audits WHERE kind = 'COMMANDER' ORDER BY created_at DESC LIMIT 100`,
          );
      if (res.rows.length > 0) return res.rows.map((r) => r.record_json);
    } catch {
      // fall through
    }
    return this.fallback.listCommanderAudits(incidentId);
  }
}
