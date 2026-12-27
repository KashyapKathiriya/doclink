import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { errors, NoContent, PageTime, text } from '../schemas.js';
import { sessionOf } from '../session.js';

const Token = z.object({ token: z.string().max(100).regex(/^[\w-]+$/) });
const ViewKey = z.object({ 'x-view-key': z.string().max(100) });

export const viewerRoutes: FastifyPluginAsyncZod<Deps> = async (app, deps) => {
  const { viewer, accounts } = deps.engine;

  app.get(
    '/view/:token',
    {
      schema: {
        params: Token,
        response: {
          200: z.object({
            name: z.string(),
            sender: z.string(),
            senderName: z.string(),
            pageCount: z.number().int().nullable(),
            needsPasscode: z.boolean(),
          }),
          ...errors,
        },
      },
    },
    async (request) => viewer.peek(request.params.token),
  );

  // Opening is a POST so that mail scanners and link previews do not count as readers.
  app.post(
    '/view/:token/open',
    {
      schema: {
        params: Token,
        body: z.object({ passcode: z.string().max(100).optional(), resume: z.string().max(100).optional() }),
        response: {
          200: z.object({
            viewKey: z.string(),
            name: z.string(),
            pageCount: z.number().int(),
            allowDownload: z.boolean(),
            recorded: z.boolean(),
            sender: z.string(),
            senderName: z.string(),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const user = await accounts.userFor(sessionOf(request)).catch(() => undefined);
      const mobile = /Mobi|Android|iPhone|iPad/.test(request.headers['user-agent'] ?? '');
      return viewer.open(request.params.token, request.body, {
        address: request.ip,
        device: mobile ? 'Phone or tablet' : 'Computer',
        userId: user?.id,
      });
    },
  );

  app.get('/view/:token/file', { schema: { params: Token, headers: ViewKey } }, async (request, reply) => {
    const { size, stream } = await viewer.file(request.params.token, String(request.headers['x-view-key']));
    return reply.header('content-type', 'application/pdf').header('content-length', size).send(stream);
  });

  app.post(
    '/view/:token/progress',
    {
      schema: {
        params: Token,
        headers: ViewKey,
        body: z.object({
          pages: z
            .array(PageTime.extend({ page: z.number().int().min(1), seconds: z.number().int().min(0).max(43200) }))
            .max(200),
        }),
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      await viewer.progress(request.params.token, String(request.headers['x-view-key']), request.body.pages);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/view/:token/report',
    { schema: { params: Token, body: z.object({ reason: text(5, 1000) }), response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      await viewer.report(request.params.token, request.body.reason, request.ip);
      return reply.status(204).send(null);
    },
  );
};
