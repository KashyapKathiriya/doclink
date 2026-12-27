import { readFile } from 'node:fs/promises';
import pg from 'pg';

export type Db = pg.Pool;

export function createDb(connectionString: string): Db {
  const db = new pg.Pool({ connectionString, max: 5, connectionTimeoutMillis: 8000, query_timeout: 30_000 });
  // Hosted databases drop idle connections. Without a listener that ends the process.
  db.on('error', (error) => console.error('Idle database connection lost:', error.message));
  return db;
}

export async function transaction<T>(db: Db, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // A connection that cannot roll back must not go back to the pool mid-transaction.
    await client.query('ROLLBACK').catch(() => (broken = true));
    throw error;
  } finally {
    client.release(broken);
  }
}

/** Safe to run from several instances at once. */
export async function migrate(db: Db) {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await transaction(db, async (client) => {
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query('SELECT pg_advisory_xact_lock(727274)');
    await client.query(schema);
  });
}
