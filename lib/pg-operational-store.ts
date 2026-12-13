import crypto from "node:crypto";
import { Pool } from "pg";

const globalForOpsPg = globalThis as unknown as {
  opsPgPool?: Pool;
  opsSchemaReady?: Promise<void>;
  memMedia?: Map<string, StoredMediaRecord>;
  memMetadata?: Map<string, Record<string, unknown>>;
  memPatrolTeams?: Map<string, PatrolTeamRecord>;
  memGovAudits?: GovernanceAuditEntry[];
  memAlertAcks?: Map<string, AlertAckRecord>;
};

export interface StoredMediaRecord {
  id: string;
  ownerUserId: string;
  reportId: string | null;
  mediaKind: "image" | "audio" | "video" | "other";
  mimeType: string;
  fileName: string;
  dataBytes: Buffer;
  createdAt: string;
}

export interface PatrolTeamRecord {
  id: string;
  name: string;
  divisionId: string;
  leaderResponderId: string | null;
  memberResponderIds: string[];
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceAuditEntry {
  id: string;
  category: "USER_RBAC" | "AREA_CONFIG" | "SETTINGS" | "PATROL_TEAM" | "ALERT" | "VERIFICATION" | "RESOLUTION";
  actorUserId: string;
  actorName: string | null;
  action: string;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export type AlertAckResponseType = "RECEIVED" | "UNDERSTOOD" | "NEED_ASSISTANCE";

export interface AlertAckRecord {
  alertId: string;
  userId: string;
  responseType: AlertAckResponseType;
  note?: string;
  updatedAt: string;
}

function getPoolOrNull(): Pool | null {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;
  if (globalForOpsPg.opsPgPool) return globalForOpsPg.opsPgPool;
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  globalForOpsPg.opsPgPool = pool;
  return pool;
}

function getMemoryFallbackMaps() {
  globalForOpsPg.memMedia ??= new Map();
  globalForOpsPg.memMetadata ??= new Map();
  globalForOpsPg.memPatrolTeams ??= new Map();
  globalForOpsPg.memGovAudits ??= [];
  globalForOpsPg.memAlertAcks ??= new Map();
  return {
    media: globalForOpsPg.memMedia,
    metadata: globalForOpsPg.memMetadata,
    patrolTeams: globalForOpsPg.memPatrolTeams,
    govAudits: globalForOpsPg.memGovAudits,
    alertAcks: globalForOpsPg.memAlertAcks,
  };
}

export async function ensureOperationalTables(pool: Pool): Promise<void> {
  if (!globalForOpsPg.opsSchemaReady) {
    globalForOpsPg.opsSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS gaja_evidence_media (
          id TEXT PRIMARY KEY,
          owner_user_id TEXT NOT NULL,
          report_id TEXT,
          media_kind TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_name TEXT NOT NULL,
          data_bytes BYTEA NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_gaja_media_report ON gaja_evidence_media(report_id);

        CREATE TABLE IF NOT EXISTS gaja_ops_metadata (
          entity_kind TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          updated_by TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (entity_kind, entity_id)
        );
        CREATE INDEX IF NOT EXISTS idx_gaja_ops_meta_kind ON gaja_ops_metadata(entity_kind);

        CREATE TABLE IF NOT EXISTS gaja_patrol_teams (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          division_id TEXT NOT NULL,
          leader_responder_id TEXT,
          member_responder_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_by TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS gaja_governance_audits (
          id TEXT PRIMARY KEY,
          category TEXT NOT NULL,
          actor_user_id TEXT NOT NULL,
          actor_name TEXT,
          action TEXT NOT NULL,
          target_id TEXT,
          details JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_gaja_gov_audits_created ON gaja_governance_audits(created_at DESC);

        CREATE TABLE IF NOT EXISTS gaja_alert_acknowledgements (
          alert_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          response_type TEXT NOT NULL DEFAULT 'RECEIVED',
          note TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (alert_id, user_id)
        );
        CREATE INDEX IF NOT EXISTS idx_gaja_alert_acks_alert ON gaja_alert_acknowledgements(alert_id);
      `);
    })().catch((err) => {
      globalForOpsPg.opsSchemaReady = undefined;
      throw err;
    });
  }
  await globalForOpsPg.opsSchemaReady;
}

export async function saveEvidenceMedia(params: {
  id: string;
  ownerUserId: string;
  reportId?: string | null;
  mediaKind: StoredMediaRecord["mediaKind"];
  mimeType: string;
  fileName: string;
  dataBytes: Buffer;
}): Promise<StoredMediaRecord> {
  const pool = getPoolOrNull();
  const createdAt = new Date().toISOString();
  const record: StoredMediaRecord = {
    id: params.id,
    ownerUserId: params.ownerUserId,
    reportId: params.reportId ?? null,
    mediaKind: params.mediaKind,
    mimeType: params.mimeType,
    fileName: params.fileName,
    dataBytes: Buffer.from(params.dataBytes),
    createdAt,
  };

  if (!pool) {
    getMemoryFallbackMaps().media.set(params.id, record);
    return record;
  }

  await ensureOperationalTables(pool);
  await pool.query(
    `INSERT INTO gaja_evidence_media (id, owner_user_id, report_id, media_kind, mime_type, file_name, data_bytes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET
       owner_user_id = CASE WHEN gaja_evidence_media.owner_user_id = 'system' THEN EXCLUDED.owner_user_id ELSE gaja_evidence_media.owner_user_id END,
       report_id = COALESCE(EXCLUDED.report_id, gaja_evidence_media.report_id)`,
    [
      record.id,
      record.ownerUserId,
      record.reportId,
      record.mediaKind,
      record.mimeType,
      record.fileName,
      record.dataBytes,
    ],
  );
  return record;
}

export async function getEvidenceMediaById(id: string): Promise<StoredMediaRecord | null> {
  const pool = getPoolOrNull();
  if (!pool) {
    return getMemoryFallbackMaps().media.get(id) ?? null;
  }
  await ensureOperationalTables(pool);
  const res = await pool.query<{
    id: string;
    owner_user_id: string;
    report_id: string | null;
    media_kind: StoredMediaRecord["mediaKind"];
    mime_type: string;
    file_name: string;
    data_bytes: Buffer;
    created_at: Date;
  }>(
    `SELECT id, owner_user_id, report_id, media_kind, mime_type, file_name, data_bytes, created_at
     FROM gaja_evidence_media WHERE id = $1`,
    [id],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    reportId: row.report_id,
    mediaKind: row.media_kind,
    mimeType: row.mime_type,
    fileName: row.file_name,
    dataBytes: row.data_bytes,
    createdAt: row.created_at.toISOString(),
  };
}

export async function getOpsMetadata<T extends Record<string, unknown>>(
  entityKind: string,
  entityId: string,
): Promise<T | null> {
  const key = `${entityKind}:${entityId}`;
  const pool = getPoolOrNull();
  if (!pool) {
    return (getMemoryFallbackMaps().metadata.get(key) as T | undefined) ?? null;
  }
  await ensureOperationalTables(pool);
  const res = await pool.query<{ metadata: T }>(
    `SELECT metadata FROM gaja_ops_metadata WHERE entity_kind = $1 AND entity_id = $2`,
    [entityKind, entityId],
  );
  return res.rows[0]?.metadata ?? null;
}

export async function listOpsMetadataByKind<T extends Record<string, unknown>>(
  entityKind: string,
  entityIds?: string[],
): Promise<Map<string, T>> {
  const pool = getPoolOrNull();
  const out = new Map<string, T>();
  if (!pool) {
    const prefix = `${entityKind}:`;
    for (const [key, value] of getMemoryFallbackMaps().metadata.entries()) {
      if (key.startsWith(prefix)) {
        const id = key.slice(prefix.length);
        if (!entityIds || entityIds.includes(id)) {
          out.set(id, value as T);
        }
      }
    }
    return out;
  }
  await ensureOperationalTables(pool);
  if (entityIds && entityIds.length === 0) return out;
  const res = entityIds
    ? await pool.query<{ entity_id: string; metadata: T }>(
        `SELECT entity_id, metadata FROM gaja_ops_metadata WHERE entity_kind = $1 AND entity_id = ANY($2::text[])`,
        [entityKind, entityIds],
      )
    : await pool.query<{ entity_id: string; metadata: T }>(
        `SELECT entity_id, metadata FROM gaja_ops_metadata WHERE entity_kind = $1`,
        [entityKind],
      );
  for (const row of res.rows) {
    out.set(row.entity_id, row.metadata);
  }
  return out;
}

export async function mergeOpsMetadata<T extends Record<string, unknown>>(params: {
  entityKind: string;
  entityId: string;
  patch: Partial<T>;
  updatedBy?: string | null;
}): Promise<T> {
  const key = `${params.entityKind}:${params.entityId}`;
  const pool = getPoolOrNull();
  if (!pool) {
    const map = getMemoryFallbackMaps().metadata;
    const prev = (map.get(key) ?? {}) as T;
    const next = { ...prev, ...params.patch } as T;
    map.set(key, next);
    return next;
  }
  await ensureOperationalTables(pool);
  const res = await pool.query<{ metadata: T }>(
    `INSERT INTO gaja_ops_metadata (entity_kind, entity_id, metadata, updated_by, updated_at)
     VALUES ($1, $2, $3::jsonb, $4, NOW())
     ON CONFLICT (entity_kind, entity_id) DO UPDATE SET
       metadata = gaja_ops_metadata.metadata || EXCLUDED.metadata,
       updated_by = COALESCE(EXCLUDED.updated_by, gaja_ops_metadata.updated_by),
       updated_at = NOW()
     RETURNING metadata`,
    [
      params.entityKind,
      params.entityId,
      JSON.stringify(params.patch),
      params.updatedBy ?? null,
    ],
  );
  return res.rows[0].metadata;
}

export async function listPatrolTeams(): Promise<PatrolTeamRecord[]> {
  const pool = getPoolOrNull();
  if (!pool) {
    return Array.from(getMemoryFallbackMaps().patrolTeams.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }
  await ensureOperationalTables(pool);
  const res = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    leader_responder_id: string | null;
    member_responder_ids: string[];
    is_active: boolean;
    created_by: string | null;
    created_at: Date;
    updated_at: Date;
  }>(
    `SELECT id, name, division_id, leader_responder_id, member_responder_ids, is_active, created_by, created_at, updated_at
     FROM gaja_patrol_teams
     ORDER BY updated_at DESC`,
  );
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    divisionId: r.division_id,
    leaderResponderId: r.leader_responder_id,
    memberResponderIds: Array.isArray(r.member_responder_ids) ? r.member_responder_ids : [],
    isActive: r.is_active,
    createdBy: r.created_by,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  }));
}

export async function createPatrolTeam(params: {
  name: string;
  divisionId: string;
  leaderResponderId?: string | null;
  memberResponderIds?: string[];
  isActive?: boolean;
  createdBy?: string | null;
}): Promise<PatrolTeamRecord> {
  const id = `team-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const members = Array.from(
    new Set(
      [
        ...(params.memberResponderIds ?? []),
        ...(params.leaderResponderId ? [params.leaderResponderId] : []),
      ].filter(Boolean),
    ),
  );
  const pool = getPoolOrNull();
  if (!pool) {
    const rec: PatrolTeamRecord = {
      id,
      name: params.name.trim(),
      divisionId: params.divisionId.trim(),
      leaderResponderId: params.leaderResponderId ?? null,
      memberResponderIds: members,
      isActive: params.isActive ?? true,
      createdBy: params.createdBy ?? null,
      createdAt: now,
      updatedAt: now,
    };
    getMemoryFallbackMaps().patrolTeams.set(id, rec);
    return rec;
  }
  await ensureOperationalTables(pool);
  const res = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    leader_responder_id: string | null;
    member_responder_ids: string[];
    is_active: boolean;
    created_by: string | null;
    created_at: Date;
    updated_at: Date;
  }>(
    `INSERT INTO gaja_patrol_teams (id, name, division_id, leader_responder_id, member_responder_ids, is_active, created_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
     RETURNING id, name, division_id, leader_responder_id, member_responder_ids, is_active, created_by, created_at, updated_at`,
    [
      id,
      params.name.trim(),
      params.divisionId.trim(),
      params.leaderResponderId ?? null,
      JSON.stringify(members),
      params.isActive ?? true,
      params.createdBy ?? null,
    ],
  );
  const r = res.rows[0];
  return {
    id: r.id,
    name: r.name,
    divisionId: r.division_id,
    leaderResponderId: r.leader_responder_id,
    memberResponderIds: Array.isArray(r.member_responder_ids) ? r.member_responder_ids : [],
    isActive: r.is_active,
    createdBy: r.created_by,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

export async function updatePatrolTeam(
  teamId: string,
  patch: {
    name?: string;
    divisionId?: string;
    leaderResponderId?: string | null;
    memberResponderIds?: string[];
    isActive?: boolean;
  },
): Promise<PatrolTeamRecord | null> {
  const pool = getPoolOrNull();
  if (!pool) {
    const existing = getMemoryFallbackMaps().patrolTeams.get(teamId);
    if (!existing) return null;
    const updated: PatrolTeamRecord = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.divisionId !== undefined ? { divisionId: patch.divisionId.trim() } : {}),
      ...(patch.leaderResponderId !== undefined
        ? { leaderResponderId: patch.leaderResponderId }
        : {}),
      ...(patch.memberResponderIds !== undefined
        ? { memberResponderIds: patch.memberResponderIds }
        : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      updatedAt: new Date().toISOString(),
    };
    getMemoryFallbackMaps().patrolTeams.set(teamId, updated);
    return updated;
  }
  await ensureOperationalTables(pool);
  const existingRes = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    leader_responder_id: string | null;
    member_responder_ids: string[];
    is_active: boolean;
    created_by: string | null;
    created_at: Date;
    updated_at: Date;
  }>(`SELECT * FROM gaja_patrol_teams WHERE id = $1`, [teamId]);
  const prev = existingRes.rows[0];
  if (!prev) return null;

  const nextLeader =
    patch.leaderResponderId !== undefined ? patch.leaderResponderId : prev.leader_responder_id;
  const baseMembers =
    patch.memberResponderIds !== undefined
      ? patch.memberResponderIds
      : Array.isArray(prev.member_responder_ids)
        ? prev.member_responder_ids
        : [];
  const nextMembers = Array.from(
    new Set([...baseMembers, ...(nextLeader ? [nextLeader] : [])].filter(Boolean)),
  );

  const res = await pool.query<{
    id: string;
    name: string;
    division_id: string;
    leader_responder_id: string | null;
    member_responder_ids: string[];
    is_active: boolean;
    created_by: string | null;
    created_at: Date;
    updated_at: Date;
  }>(
    `UPDATE gaja_patrol_teams
     SET name = $2,
         division_id = $3,
         leader_responder_id = $4,
         member_responder_ids = $5::jsonb,
         is_active = $6,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, name, division_id, leader_responder_id, member_responder_ids, is_active, created_by, created_at, updated_at`,
    [
      teamId,
      patch.name?.trim() ?? prev.name,
      patch.divisionId?.trim() ?? prev.division_id,
      nextLeader,
      JSON.stringify(nextMembers),
      patch.isActive ?? prev.is_active,
    ],
  );
  const r = res.rows[0];
  return {
    id: r.id,
    name: r.name,
    divisionId: r.division_id,
    leaderResponderId: r.leader_responder_id,
    memberResponderIds: Array.isArray(r.member_responder_ids) ? r.member_responder_ids : [],
    isActive: r.is_active,
    createdBy: r.created_by,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

export async function recordGovernanceAudit(params: {
  category: GovernanceAuditEntry["category"];
  actorUserId: string;
  actorName?: string | null;
  action: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}): Promise<GovernanceAuditEntry> {
  const entry: GovernanceAuditEntry = {
    id: `gov-${crypto.randomUUID().slice(0, 12)}`,
    category: params.category,
    actorUserId: params.actorUserId,
    actorName: params.actorName ?? null,
    action: params.action,
    targetId: params.targetId ?? null,
    details: params.details ?? {},
    createdAt: new Date().toISOString(),
  };
  const pool = getPoolOrNull();
  if (!pool) {
    const list = getMemoryFallbackMaps().govAudits;
    list.unshift(entry);
    if (list.length > 200) list.pop();
    return entry;
  }
  await ensureOperationalTables(pool);
  await pool.query(
    `INSERT INTO gaja_governance_audits (id, category, actor_user_id, actor_name, action, target_id, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      entry.id,
      entry.category,
      entry.actorUserId,
      entry.actorName,
      entry.action,
      entry.targetId,
      JSON.stringify(entry.details),
    ],
  );
  return entry;
}

export async function listGovernanceAudits(limit = 50): Promise<GovernanceAuditEntry[]> {
  const pool = getPoolOrNull();
  if (!pool) {
    return getMemoryFallbackMaps().govAudits.slice(0, limit);
  }
  await ensureOperationalTables(pool);
  const res = await pool.query<{
    id: string;
    category: GovernanceAuditEntry["category"];
    actor_user_id: string;
    actor_name: string | null;
    action: string;
    target_id: string | null;
    details: Record<string, unknown>;
    created_at: Date;
  }>(
    `SELECT id, category, actor_user_id, actor_name, action, target_id, details, created_at
     FROM gaja_governance_audits
     ORDER BY created_at DESC
     LIMIT $1`,
    [Math.max(1, Math.min(200, limit))],
  );
  return res.rows.map((r) => ({
    id: r.id,
    category: r.category,
    actorUserId: r.actor_user_id,
    actorName: r.actor_name,
    action: r.action,
    targetId: r.target_id,
    details: r.details ?? {},
    createdAt: r.created_at.toISOString(),
  }));
}

export async function saveAlertAcknowledgement(params: {
  alertId: string;
  userId: string;
  responseType: AlertAckResponseType;
  note?: string;
}): Promise<AlertAckRecord> {
  const rec: AlertAckRecord = {
    alertId: params.alertId,
    userId: params.userId,
    responseType: params.responseType,
    note: params.note?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };
  const pool = getPoolOrNull();
  if (!pool) {
    getMemoryFallbackMaps().alertAcks.set(`${params.alertId}:${params.userId}`, rec);
    return rec;
  }
  await ensureOperationalTables(pool);
  await pool.query(
    `INSERT INTO gaja_alert_acknowledgements (alert_id, user_id, response_type, note, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (alert_id, user_id) DO UPDATE SET
       response_type = EXCLUDED.response_type,
       note = COALESCE(EXCLUDED.note, gaja_alert_acknowledgements.note),
       updated_at = NOW()`,
    [params.alertId, params.userId, params.responseType, rec.note ?? null],
  );
  return rec;
}

export async function listAlertAckStats(
  alertIds: string[],
  currentUserId?: string,
): Promise<
  Map<
    string,
    {
      received: number;
      understood: number;
      needAssistance: number;
      total: number;
      myResponseType?: AlertAckResponseType;
    }
  >
> {
  const out = new Map<
    string,
    {
      received: number;
      understood: number;
      needAssistance: number;
      total: number;
      myResponseType?: AlertAckResponseType;
    }
  >();
  if (alertIds.length === 0) return out;
  const pool = getPoolOrNull();
  if (!pool) {
    for (const ack of getMemoryFallbackMaps().alertAcks.values()) {
      if (!alertIds.includes(ack.alertId)) continue;
      const entry = out.get(ack.alertId) ?? {
        received: 0,
        understood: 0,
        needAssistance: 0,
        total: 0,
      };
      entry.total += 1;
      if (ack.responseType === "UNDERSTOOD") entry.understood += 1;
      else if (ack.responseType === "NEED_ASSISTANCE") entry.needAssistance += 1;
      else entry.received += 1;
      if (currentUserId && ack.userId === currentUserId) {
        entry.myResponseType = ack.responseType;
      }
      out.set(ack.alertId, entry);
    }
    return out;
  }
  await ensureOperationalTables(pool);
  const res = await pool.query<{
    alert_id: string;
    user_id: string;
    response_type: AlertAckResponseType;
  }>(
    `SELECT alert_id, user_id, response_type FROM gaja_alert_acknowledgements WHERE alert_id = ANY($1::text[])`,
    [alertIds],
  );
  for (const row of res.rows) {
    const entry = out.get(row.alert_id) ?? {
      received: 0,
      understood: 0,
      needAssistance: 0,
      total: 0,
    };
    entry.total += 1;
    if (row.response_type === "UNDERSTOOD") entry.understood += 1;
    else if (row.response_type === "NEED_ASSISTANCE") entry.needAssistance += 1;
    else entry.received += 1;
    if (currentUserId && row.user_id === currentUserId) {
      entry.myResponseType = row.response_type;
    }
    out.set(row.alert_id, entry);
  }
  return out;
}
