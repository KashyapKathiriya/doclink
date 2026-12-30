import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import swagger from '@fastify/swagger';
import { EngineError, type Engine } from '@sentleaf/engine';
import Fastify from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Config } from './config.js';
import { authRoutes } from './routes/auth.js';
import { documentRoutes } from './routes/documents.js';
import { linkRoutes } from './routes/links.js';
import { viewerRoutes } from './routes/viewer.js';
import { sessionOf } from './session.js';

export type Deps = { engine: Engine; config: Config };

export async function buildApp({ engine, config }: Deps, options: { logger?: boolean } = {}) {
  const app = Fastify({
    trustProxy: true,
    // Link tokens are part of the URL, so logs name the route pattern instead.
    logger: options.logger
      ? { serializers: { req: (request) => ({ method: request.method, route: request.routeOptions?.url }) } }
      : false,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet);
  await app.register(cookie);
  await app.register(swagger, {
    openapi: { info: { title: 'Sentleaf API', version: '1.1.0' } },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  });

  // Browsers send Origin on every cross-site write, so this blocks forged requests.
  app.addHook('onRequest', async (request) => {
    const { origin } = request.headers;
    if (origin && origin !== config.webOrigin && !['GET', 'HEAD'].includes(request.method)) {
      throw new EngineError(403, 'bad_origin', 'Request origin is not allowed.');
    }
  });

  // The demo account is shared by strangers, so it can look but not change anything.
  // Listed here are the writes that are not the account's own data.
  const open = ['/v1/auth/login', '/v1/auth/logout', '/v1/auth/signup', '/v1/auth/demo'];
  app.addHook('preHandler', async (request) => {
    const route = request.routeOptions.url ?? '';
    if (['GET', 'HEAD'].includes(request.method) || open.includes(route) || route.startsWith('/v1/view/')) return;
    const user = await engine.accounts.userFor(sessionOf(request)).catch(() => undefined);
    if (user?.demo) throw new EngineError(403, 'demo', 'The demo is read-only. Nothing in it can be changed.');
  });

  app.addHook('onSend', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
    if (error instanceof EngineError) {
      return reply.status(error.statusCode).send({ code: error.code, message: error.message });
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      const first = error.validation[0]!;
      const field = first.instancePath.replace(/^\//, '');
      return reply.status(400).send({ code: 'invalid', message: `${field}: ${first.message}` });
    }
    // Postgres class 22 is bad input, such as a NUL character in a name.
    if (error.code?.startsWith('22')) return reply.status(400).send({ code: 'invalid', message: 'That value is not valid.' });
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    return reply.status(status).send({
      code: error.code ?? 'error',
      message: status >= 500 ? 'Something went wrong.' : error.message,
    });
  });

  app.get('/v1/health', { schema: { hide: true } }, async () => {
    await engine.ping();
    return { ok: true };
  });

  const deps = { engine, config };
  await app.register(authRoutes, { prefix: '/v1', ...deps });
  await app.register(documentRoutes, { prefix: '/v1', ...deps });
  await app.register(linkRoutes, { prefix: '/v1', ...deps });
  await app.register(viewerRoutes, { prefix: '/v1', ...deps });

  return app;
}
