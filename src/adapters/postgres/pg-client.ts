import { Pool, type PoolClient, type PoolConfig, type QueryResult, type QueryResultRow } from 'pg';
import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env';
import { logger as defaultLogger } from '../../config/logger';

export interface PgPingResult {
  ok: boolean;
  postgisAvailable: boolean;
  postgisVersion?: string;
  latencyMs: number;
  error?: string;
}

export interface PgHealthStatus {
  connected: boolean;
  postgisAvailable: boolean;
  postgisVersion?: string;
  degraded: boolean;
  poolTotalCount: number;
  poolIdleCount: number;
  poolWaitingCount: number;
  lastError?: string;
  lastCheckedAt: string;
}

export interface PgClientManagerOptions {
  env?: Pick<
    AppEnv,
    'DATABASE_URL' | 'PG_POOL_MAX' | 'PG_IDLE_TIMEOUT_MS' | 'PG_CONNECTION_TIMEOUT_MS'
  >;
  poolConfig?: PoolConfig;
  pool?: Pool;
  log?: Logger;
}

/**
 * Manages the PostgreSQL/PostGIS connection pool, transactions, and health diagnostics.
 * Guards against transient failures so idle pool errors never crash the runtime.
 */
export class PgClientManager {
  private readonly pool: Pool;
  private readonly log: Logger;
  private lastError?: string;
  private lastPostgisVersion?: string;
  private closed = false;

  constructor(options: PgClientManagerOptions = {}) {
    this.log = (options.log ?? defaultLogger).child({ component: 'pg-client' });

    if (options.pool) {
      this.pool = options.pool;
    } else {
      const config: PoolConfig = options.poolConfig ?? {
        connectionString: options.env?.DATABASE_URL,
        max: options.env?.PG_POOL_MAX ?? 10,
        idleTimeoutMillis: options.env?.PG_IDLE_TIMEOUT_MS ?? 30_000,
        connectionTimeoutMillis: options.env?.PG_CONNECTION_TIMEOUT_MS ?? 5_000,
      };
      this.pool = new Pool(config);
    }

    this.pool.on('error', (error: Error) => {
      this.lastError = error.message;
      this.log.error(
        {
          event: 'pg.pool.error',
          errMessage: error.message,
          errCode: (error as NodeJS.ErrnoException).code,
        },
        'Unexpected error on idle PostgreSQL pool client',
      );
    });
  }

  /**
   * Executes a strictly parameterized SQL query against the pool.
   */
  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    if (this.closed) {
      throw new Error('PgClientManager has already been shut down.');
    }

    try {
      const result = await this.pool.query<T>(text, params);
      this.lastError = undefined;
      return result;
    } catch (error) {
      const err = error as Error & { code?: string };
      this.lastError = err.message;
      this.log.error(
        {
          event: 'pg.query.error',
          errMessage: err.message,
          errCode: err.code,
        },
        'PostgreSQL query failed',
      );
      throw error;
    }
  }

  /**
   * Runs a callback inside a PostgreSQL transaction with automatic COMMIT / ROLLBACK.
   */
  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    if (this.closed) {
      throw new Error('PgClientManager has already been shut down.');
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      this.lastError = undefined;
      return result;
    } catch (error) {
      const err = error as Error & { code?: string };
      this.lastError = err.message;
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        this.log.error(
          {
            event: 'pg.transaction.rollback_error',
            errMessage: (rollbackError as Error).message,
          },
          'Failed to rollback PostgreSQL transaction',
        );
      }
      this.log.error(
        {
          event: 'pg.transaction.error',
          errMessage: err.message,
          errCode: err.code,
        },
        'PostgreSQL transaction failed and was rolled back',
      );
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Checks PostgreSQL connectivity (`SELECT 1`) and PostGIS availability (`PostGIS_Version()`).
   * Never throws on transient database or extension errors.
   */
  async ping(): Promise<PgPingResult> {
    const startedAt = Date.now();
    if (this.closed) {
      return {
        ok: false,
        postgisAvailable: false,
        latencyMs: Date.now() - startedAt,
        error: 'Pool is closed',
      };
    }

    try {
      await this.pool.query('SELECT 1 AS ok');
    } catch (error) {
      const errMsg = (error as Error).message;
      this.lastError = errMsg;
      this.log.warn(
        { event: 'pg.ping.failed', errMessage: errMsg },
        'PostgreSQL connectivity ping failed',
      );
      return {
        ok: false,
        postgisAvailable: false,
        latencyMs: Date.now() - startedAt,
        error: errMsg,
      };
    }

    try {
      const postgisResult = await this.pool.query<{ version: string }>(
        'SELECT PostGIS_Version() AS version',
      );
      const version = postgisResult.rows[0]?.version;
      this.lastPostgisVersion = version;
      this.lastError = undefined;
      return {
        ok: true,
        postgisAvailable: Boolean(version),
        postgisVersion: version,
        latencyMs: Date.now() - startedAt,
      };
    } catch (error) {
      const errMsg = (error as Error).message;
      this.lastError = errMsg;
      this.log.warn(
        { event: 'pg.postgis.unavailable', errMessage: errMsg },
        'PostgreSQL reachable, but PostGIS_Version() check failed',
      );
      return {
        ok: true,
        postgisAvailable: false,
        latencyMs: Date.now() - startedAt,
        error: errMsg,
      };
    }
  }

  /**
   * Returns structured health and pool utilization metrics without throwing.
   */
  async getHealth(): Promise<PgHealthStatus> {
    const pingResult = await this.ping();
    return {
      connected: pingResult.ok,
      postgisAvailable: pingResult.postgisAvailable,
      postgisVersion: pingResult.postgisVersion ?? this.lastPostgisVersion,
      degraded: !pingResult.ok || !pingResult.postgisAvailable,
      poolTotalCount: this.pool.totalCount,
      poolIdleCount: this.pool.idleCount,
      poolWaitingCount: this.pool.waitingCount,
      lastError: pingResult.error ?? this.lastError,
      lastCheckedAt: new Date().toISOString(),
    };
  }

  /**
   * Gracefully drains and closes the underlying pool. Idempotent.
   */
  async shutdown(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.pool.end();
    } catch (error) {
      this.log.error(
        {
          event: 'pg.shutdown.error',
          errMessage: (error as Error).message,
        },
        'Error while shutting down PostgreSQL pool',
      );
    }
  }
}
