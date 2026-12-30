import { EngineError } from '@sentleaf/engine';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { errors, NoContent, text, User } from '../schemas.js';
import { clearSession, sessionOf, setSession, userOf } from '../session.js';

const email = z.email().max(200);
const password = z.string().min(10).max(200);

export const authRoutes: FastifyPluginAsyncZod<Deps> = async (app, deps) => {
  const { accounts } = deps.engine;

  app.post(
    '/auth/signup',
    {
      schema: {
        body: z.object({ name: text(1, 60), email, password, inviteCode: z.string().trim().max(200) }),
        response: { 201: User, ...errors },
      },
    },
    async (request, reply) => {
      const { user, session } = await accounts.signUp(request.body, request.ip);
      setSession(deps, reply, session);
      return reply.status(201).send(user);
    },
  );

  app.post(
    '/auth/login',
    { schema: { body: z.object({ email, password: z.string().max(200) }), response: { 200: User, ...errors } } },
    async (request, reply) => {
      const { user, session } = await accounts.signIn(request.body, request.ip);
      setSession(deps, reply, session);
      return user;
    },
  );

  app.post('/auth/demo', { schema: { response: { 204: NoContent, ...errors } } }, async (request, reply) => {
    if (!deps.config.demo) throw new EngineError(404, 'not_found', 'The demo is not available here.');
    const { session } = await deps.engine.demo.start(request.ip);
    setSession(deps, reply, session);
    return reply.status(204).send(null);
  });

  app.post('/auth/logout', { schema: { response: { 204: NoContent } } }, async (request, reply) => {
    await accounts.signOut(sessionOf(request));
    clearSession(reply);
    return reply.status(204).send(null);
  });

  app.get('/auth/me', { schema: { response: { 200: User, ...errors } } }, (request) => userOf(deps, request));

  app.patch(
    '/auth/me',
    { schema: { body: z.object({ name: text(1, 60) }), response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      await accounts.rename((await userOf(deps, request)).id, request.body.name);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/auth/password',
    {
      schema: {
        body: z.object({ current: z.string().max(200), next: password }),
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      const user = await userOf(deps, request);
      await accounts.changePassword(user.id, request.body.current, request.body.next, sessionOf(request)!);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/auth/delete',
    { schema: { body: z.object({ password: z.string().max(200) }), response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      await accounts.deleteAccount((await userOf(deps, request)).id, request.body.password);
      clearSession(reply);
      return reply.status(204).send(null);
    },
  );
};
