import type { Db } from './db.js';
import { ApiError } from './errors.js';

/** Counts one attempt against `key` and throws once a window holds more than `max`. */
export async function limit(db: Db, key: string, max: number, windowSeconds: number) {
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
    throw new ApiError(429, 'rate_limited', 'Too many attempts. Try again later.');
  }
}
