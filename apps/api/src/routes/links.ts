import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { errors, Id, Link, NoContent, PageTime, text, View } from '../schemas.js';
import { userOf } from '../session.js';

const TEN_YEARS = 10 * 365 * 86_400_000;

const expiresAt = z.iso
  .datetime({ offset: true })
  .refine((value) => Date.parse(value) > Date.now(), 'must be in the future')
  .refine((value) => Date.parse(value) < Date.now() + TEN_YEARS, 'is too far away')
  .nullable();

const settings = {
  label: text(1, 100),
  passcode: z.string().min(4).max(100).nullable(),
  expiresAt,
  allowDownload: z.boolean(),
};

export const linkRoutes: FastifyPluginAsyncZod<Deps> = async (app, deps) => {
  const { links } = deps.engine;

  app.post(
    '/documents/:id/links',
    {
      schema: {
        params: Id,
        body: z.object({
          label: settings.label,
          passcode: settings.passcode.default(null),
          expiresAt: expiresAt.default(null),
          allowDownload: settings.allowDownload.default(false),
        }),
        response: { 201: Link, ...errors },
      },
    },
    async (request, reply) => {
      const user = await userOf(deps, request);
      return reply.status(201).send(await links.create(user.id, request.params.id, request.body));
    },
  );

  app.patch(
    '/links/:id',
    { schema: { params: Id, body: z.object(settings).partial(), response: { 200: Link, ...errors } } },
    async (request) => links.update((await userOf(deps, request)).id, request.params.id, request.body),
  );

  app.post(
    '/links/:id/revoke',
    { schema: { params: Id, response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      await links.revoke((await userOf(deps, request)).id, request.params.id);
      return reply.status(204).send(null);
    },
  );

  app.get(
    '/links/:id/views',
    {
      schema: {
        params: Id,
        response: {
          200: z.object({
            label: z.string(),
            documentId: z.uuid(),
            pageCount: z.number().int(),
            totals: z.array(PageTime),
            views: z.array(View),
          }),
          ...errors,
        },
      },
    },
    async (request) => links.report((await userOf(deps, request)).id, request.params.id),
  );
};
