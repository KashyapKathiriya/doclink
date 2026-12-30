import type { Db } from './db.js';
import { EngineError } from './errors.js';
import type { Limits } from './config.js';
import { forgive, limit } from './rateLimit.js';
import { hashPassword, newToken, sameSecret, sha256, verifyPassword } from './security.js';

export type User = { id: string; email: string; name: string; demo: boolean };

export const SESSION_DAYS = 30;

export function accounts(db: Db, limits: Limits) {
  // Compared against when the email is unknown, so both cases take the same time.
  const decoy = hashPassword('decoy-password');

  async function startSession(userId: string) {
    const token = newToken();
    await db.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
      [sha256(token), userId, SESSION_DAYS],
    );
    return token;
  }

  async function checkPassword(userId: string, password: string) {
    await limit(db, `password:${userId}`, 10, 900);
    const { rows } = await db.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) {
      throw new EngineError(403, 'bad_password', 'That password is not right.');
    }
    await forgive(db, `password:${userId}`);
  }

  return {
    async signUp(input: { name: string; email: string; password: string; inviteCode: string }, address: string) {
      await limit(db, `signup:${address}`, 10, 3600);
      // Holds even if the address is faked. Only failures stay counted.
      await limit(db, 'signup:all', 100, 3600);
      if (!limits.inviteCode || !sameSecret(input.inviteCode, limits.inviteCode)) {
        throw new EngineError(403, 'bad_invite', 'That invite code is not valid.');
      }
      await forgive(db, 'signup:all');
      const email = input.email.toLowerCase();
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id`,
        [email, await hashPassword(input.password), input.name],
      );
      if (!rows[0]) throw new EngineError(409, 'email_taken', 'An account with this email already exists.');
      return { user: { id: rows[0].id, email, name: input.name, demo: false }, session: await startSession(rows[0].id) };
    },

    async signIn(input: { email: string; password: string }, address: string) {
      const email = input.email.toLowerCase();
      // Only failures add up. The per-address count stops one machine from locking others out quickly.
      const keys = [`login:${email}:${address}`, `login:${email}`, `login-from:${address}`] as const;
      await limit(db, keys[0], 10, 900);
      await limit(db, keys[1], 50, 900);
      await limit(db, keys[2], 40, 900);
      const { rows } = await db.query<{ id: string; name: string; password_hash: string }>(
        'SELECT id, name, password_hash FROM users WHERE email = $1',
        [email],
      );
      const valid = await verifyPassword(input.password, rows[0]?.password_hash ?? (await decoy));
      if (!rows[0] || !valid) throw new EngineError(401, 'bad_login', 'Wrong email or password.');
      for (const key of keys) await forgive(db, key);
      return { user: { id: rows[0].id, email, name: rows[0].name, demo: false }, session: await startSession(rows[0].id) };
    },

    async userFor(session: string | undefined): Promise<User> {
      if (session) {
        const { rows } = await db.query<User>(
          `SELECT u.id, u.email, u.name, u.demo FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [sha256(session)],
        );
        if (rows[0]) return rows[0];
      }
      throw new EngineError(401, 'signed_out', 'Sign in to continue.');
    },

    async signOut(session: string | undefined) {
      if (session) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(session)]);
    },

    async rename(userId: string, name: string) {
      await db.query('UPDATE users SET name = $2 WHERE id = $1', [userId, name]);
    },

    /** Changing the password signs out every other device. */
    async changePassword(userId: string, current: string, next: string, keepSession: string) {
      await checkPassword(userId, current);
      await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, await hashPassword(next)]);
      await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, sha256(keepSession)]);
    },

    /** Removes the account with its documents, links and visit records. */
    async deleteAccount(userId: string, password: string) {
      await checkPassword(userId, password);
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    },
  };
}
