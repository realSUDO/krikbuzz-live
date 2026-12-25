import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.js';

const databaseUrl = process.env.DATABASE_URL;

export const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 3_000,
    })
  : null;

export const db = pool ? drizzle(pool, { schema }) : null;

export type DatabaseStatus = 'connected' | 'unconfigured' | 'disconnected';

export async function checkDatabaseConnection(): Promise<DatabaseStatus> {
  if (!pool) {
    return 'unconfigured';
  }

  try {
    await pool.query('SELECT 1');
    return 'connected';
  } catch {
    return 'disconnected';
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (pool) {
    await pool.end();
  }
}
