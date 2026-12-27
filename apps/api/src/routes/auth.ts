import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { endSession, requireUser, startSession } from '../auth.js';
import { ApiError } from '../errors.js';
import { limit } from '../rateLimit.js';
import { errors, NoContent, User } from '../schemas.js';
import { hashPassword, sameSecret, verifyPassword } from '../security.js';

const email = z.email().max(200).transform((value) => value.toLowerCase());

export const authRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db, config }) => {
  // Compared against when the email is unknown, so both cases take the same time.
  const decoy = await hashPassword('decoy-password');

  app.post(
    '/auth/signup',
    {
      schema: {
        body: z.object({
          name: z.string().trim().min(1).max(60),
          email,
          password: z.string().min(10).max(200),
          inviteCode: z.string().trim().max(200),
        }),
        response: { 201: User, ...errors },
      },
    },
    async (request, reply) => {
      await limit(db, `signup:${request.ip}`, 10, 3600);
      // A second limit that does not depend on the address, which a client can fake.
      await limit(db, 'signup:all', 50, 3600);
      const { name, email, password, inviteCode } = request.body;
      if (!config.inviteCode || !sameSecret(inviteCode, config.inviteCode)) {
        throw new ApiError(403, 'bad_invite', 'That invite code is not valid.');
      }
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id`,
        [email, await hashPassword(password), name],
      );
      if (!rows[0]) throw new ApiError(409, 'email_taken', 'An account with this email already exists.');
      await startSession(db, config, reply, rows[0].id);
      return reply.status(201).send({ id: rows[0].id, email });
    },
  );

  app.post(
    '/auth/login',
    {
      schema: {
        body: z.object({ email, password: z.string().max(200) }),
        response: { 200: User, ...errors },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      await limit(db, `login:${email}`, 10, 900);
      const { rows } = await db.query<{ id: string; password_hash: string }>(
        'SELECT id, password_hash FROM users WHERE email = $1',
        [email],
      );
      const valid = await verifyPassword(password, rows[0]?.password_hash ?? decoy);
      if (!rows[0] || !valid) throw new ApiError(401, 'bad_login', 'Wrong email or password.');
      await startSession(db, config, reply, rows[0].id);
      return { id: rows[0].id, email };
    },
  );

  app.post('/auth/logout', { schema: { response: { 204: NoContent } } }, async (request, reply) => {
    await endSession(db, request, reply);
    return reply.status(204).send(null);
  });

  app.get('/auth/me', { schema: { response: { 200: User, ...errors } } }, (request) => requireUser(db, request));
};
