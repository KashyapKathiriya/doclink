import { readFile } from 'node:fs/promises';
import pg from 'pg';

export type Db = pg.Pool;

export function createDb(connectionString: string): Db {
  return new pg.Pool({ connectionString, max: 5 });
}

export async function migrate(db: Db) {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}
