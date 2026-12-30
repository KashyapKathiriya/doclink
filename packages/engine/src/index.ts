/**
 * The Sentleaf engine: accounts, documents, tracked links and visit records on Postgres.
 * It knows nothing about HTTP. Any app can use it through `createEngine`.
 */
import { accounts } from './accounts.js';
import { defaultLimits, type Limits } from './config.js';
import { createDb, migrate, type Db } from './db.js';
import { demo } from './demo.js';
import { documents } from './documents.js';
import { links } from './links.js';
import { viewer } from './viewer.js';

export function createEngine(options: { databaseUrl: string } & Partial<Limits>) {
  const { databaseUrl, ...overrides } = options;
  const limits: Limits = { ...defaultLimits, ...overrides };
  const db: Db = createDb(databaseUrl);
  return {
    limits,
    db,
    accounts: accounts(db, limits),
    documents: documents(db, limits),
    links: links(db),
    viewer: viewer(db),
    demo: demo(db, limits),
    migrate: () => migrate(db),
    /** Throws unless the database answers. */
    ping: async () => void (await db.query('SELECT 1')),
    close: () => db.end(),
  };
}

export type Engine = ReturnType<typeof createEngine>;
export { EngineError } from './errors.js';
export { SESSION_DAYS, type User } from './accounts.js';
export type { Limits } from './config.js';
export type { DocumentSummary } from './documents.js';
export type { Link, LinkSettings, LinkStatus } from './links.js';
export type { Device } from './viewer.js';
