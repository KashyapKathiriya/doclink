import type { Db } from './db.js';
import { EngineError } from './errors.js';

/** Counts one attempt against `key` and throws once a window holds more than `max`. */
export async function limit(db: Db, key: string, max: number, windowSeconds: number) {
  // Old rows are swept now and then, so there is no scheduled job to run.
  if (Math.random() < 0.01) {
    await db.query('DELETE FROM rate_limits WHERE reset_at < now()');
    await db.query('DELETE FROM sessions WHERE expires_at < now()');
  }
  const { rows } = await db.query<{ count: number }>(
    `INSERT INTO rate_limits AS r (key, count, reset_at)
     VALUES ($1, 1, now() + make_interval(secs => $2))
     ON CONFLICT (key) DO UPDATE SET
       count    = CASE WHEN r.reset_at < now() THEN 1 ELSE r.count + 1 END,
       reset_at = CASE WHEN r.reset_at < now() THEN EXCLUDED.reset_at ELSE r.reset_at END
     RETURNING count`,
    [key, windowSeconds],
  );
  if (rows[0]!.count > max) {
    throw new EngineError(429, 'rate_limited', 'Too many attempts. Try again later.');
  }
}

/** Takes back one counted attempt, so that only failures add up. */
export async function forgive(db: Db, key: string) {
  await db.query('UPDATE rate_limits SET count = GREATEST(count - 1, 0) WHERE key = $1', [key]);
}
