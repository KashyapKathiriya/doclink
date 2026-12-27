import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { DocumentDetail, DocumentSummary, errors, Id, NoContent, text } from '../schemas.js';
import { userOf } from '../session.js';

export const documentRoutes: FastifyPluginAsyncZod<Deps> = async (app, deps) => {
  const { documents, limits } = deps.engine;

  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: limits.partBytes },
    (_request, body, done) => done(null, body),
  );

  app.get(
    '/documents',
    { schema: { response: { 200: z.array(DocumentSummary), ...errors } } },
    async (request) => documents.list((await userOf(deps, request)).id),
  );

  app.post(
    '/documents',
    {
      schema: {
        body: z.object({ name: text(1, 200), size: z.number().int().positive() }),
        response: { 201: z.object({ id: z.uuid(), partSize: z.number().int() }), ...errors },
      },
    },
    async (request, reply) => {
      const user = await userOf(deps, request);
      return reply.status(201).send(await documents.startUpload(user.id, request.body.name, request.body.size));
    },
  );

  // The body is raw bytes, which the generated client sends with a plain fetch.
  app.put(
    '/documents/:id/parts/:index',
    {
      schema: {
        params: Id.extend({ index: z.coerce.number().int().min(0).max(10_000) }),
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      const user = await userOf(deps, request);
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      await documents.addPart(user.id, request.params.id, request.params.index, body);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/documents/:id/complete',
    { schema: { params: Id, response: { 200: DocumentSummary, ...errors } } },
    async (request) => documents.finishUpload((await userOf(deps, request)).id, request.params.id),
  );

  app.get(
    '/documents/:id',
    { schema: { params: Id, response: { 200: DocumentDetail, ...errors } } },
    async (request) => documents.get((await userOf(deps, request)).id, request.params.id),
  );

  // The owner's own copy, used to draw page thumbnails beside reading times.
  app.get('/documents/:id/file', { schema: { params: Id } }, async (request, reply) => {
    const { size, stream } = await documents.file((await userOf(deps, request)).id, request.params.id);
    return reply.header('content-type', 'application/pdf').header('content-length', size).send(stream);
  });

  app.delete(
    '/documents/:id',
    { schema: { params: Id, response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      await documents.remove((await userOf(deps, request)).id, request.params.id);
      return reply.status(204).send(null);
    },
  );
};
