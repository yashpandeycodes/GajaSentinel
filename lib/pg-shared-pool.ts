import { Pool } from "pg";

const globalForSharedPg = globalThis as unknown as {
  sharedPgPool?: Pool;
  sharedPgConnectionString?: string;
};

/**
 * Returns a single shared pg.Pool across Prisma and all raw pg stores.
 * Keeping one small pool prevents exhausting Supabase Session Pooler limits
 * (15 max clients) across Next.js route handlers and server modules.
 */
export function getSharedPgPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  if (
    globalForSharedPg.sharedPgPool &&
    globalForSharedPg.sharedPgConnectionString === connectionString
  ) {
    return globalForSharedPg.sharedPgPool;
  }

  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 5_000,
  });

  globalForSharedPg.sharedPgPool = pool;
  globalForSharedPg.sharedPgConnectionString = connectionString;
  return pool;
}
