import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { ApiError } from './errors.js';
import { newToken, sha256 } from './security.js';

const COOKIE = 'session';
const DAYS = 30;

export type User = { id: string; email: string };

export async function startSession(db: Db, config: Config, reply: FastifyReply, userId: string) {
  const token = newToken();
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), userId, DAYS],
  );
  reply.setCookie(COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.production,
    maxAge: DAYS * 86400,
  });
}

export async function endSession(db: Db, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[COOKIE];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  reply.clearCookie(COOKIE, { path: '/' });
}

export async function currentUser(db: Db, request: FastifyRequest): Promise<User | null> {
  const token = request.cookies[COOKIE];
  if (!token) return null;
  const { rows } = await db.query<User>(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function requireUser(db: Db, request: FastifyRequest) {
  const user = await currentUser(db, request);
  if (!user) throw new ApiError(401, 'signed_out', 'Sign in to continue.');
  return user;
}
