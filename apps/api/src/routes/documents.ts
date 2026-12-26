import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { requireUser } from '../auth.js';
import { ApiError, notFound } from '../errors.js';
import { inspectPdf } from '../pdf.js';
import { listDocuments, listLinks } from '../queries.js';
import { limit } from '../rateLimit.js';
import { DocumentDetail, DocumentSummary, errors, Id, NoContent } from '../schemas.js';
import { putPart, readAll, readStream } from '../storage.js';

export const documentRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db, config }) => {
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: config.partBytes },
    (_request, body, done) => done(null, body),
  );

  async function pendingUpload(ownerId: string, id: string) {
    const { rows } = await db.query<{ size: number }>(
      'SELECT size FROM documents WHERE id = $1 AND owner_id = $2 AND NOT ready',
      [id, ownerId],
    );
    if (!rows[0]) throw notFound();
    return rows[0];
  }

  app.get(
    '/documents',
    { schema: { response: { 200: z.array(DocumentSummary), ...errors } } },
    async (request) => listDocuments(db, (await requireUser(db, request)).id),
  );

  app.post(
    '/documents',
    {
      schema: {
        body: z.object({ name: z.string().trim().min(1).max(200), size: z.number().int().positive() }),
        response: { 201: z.object({ id: z.uuid(), partSize: z.number().int() }), ...errors },
      },
    },
    async (request, reply) => {
      const user = await requireUser(db, request);
      await limit(db, `upload:${user.id}`, 30, 3600);
      const { name, size } = request.body;
      if (size > config.maxFileBytes) {
        const mb = Math.floor(config.maxFileBytes / 1024 / 1024);
        throw new ApiError(413, 'too_large', `Files can be at most ${mb} MB.`);
      }
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        // Locking the user row stops parallel uploads from passing the quota together.
        await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
        await client.query(
          `DELETE FROM documents WHERE owner_id = $1 AND NOT ready AND created_at < now() - interval '1 hour'`,
          [user.id],
        );
        const used = await client.query<{ total: number }>(
          'SELECT COALESCE(sum(size), 0)::int AS total FROM documents WHERE owner_id = $1',
          [user.id],
        );
        if (used.rows[0]!.total + size > config.maxUserBytes) {
          throw new ApiError(413, 'quota', 'You are out of storage. Delete a document to make room.');
        }
        const { rows } = await client.query<{ id: string }>(
          'INSERT INTO documents (owner_id, name, size) VALUES ($1, $2, $3) RETURNING id',
          [user.id, name, size],
        );
        await client.query('COMMIT');
        return reply.status(201).send({ id: rows[0]!.id, partSize: config.partBytes });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  );

  // The body is raw bytes, which the generated client sends with a plain fetch.
  app.put(
    '/documents/:id/parts/:index',
    {
      schema: {
        params: Id.extend({ index: z.coerce.number().int().min(0) }),
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      const user = await requireUser(db, request);
      const { id, index } = request.params;
      const { size } = await pendingUpload(user.id, id);
      const data = request.body as Buffer;
      const count = Math.ceil(size / config.partBytes);
      const expected = index === count - 1 ? size - index * config.partBytes : config.partBytes;
      if (index >= count || !Buffer.isBuffer(data) || data.length !== expected) {
        throw new ApiError(400, 'bad_part', 'That part does not match the declared file size.');
      }
      await putPart(db, id, index, data);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/documents/:id/complete',
    { schema: { params: Id, response: { 200: DocumentSummary, ...errors } } },
    async (request) => {
      const user = await requireUser(db, request);
      const { id } = request.params;
      const { size } = await pendingUpload(user.id, id);
      const bytes = await readAll(db, id);
      if (bytes.length !== size) throw new ApiError(400, 'incomplete', 'The upload is incomplete.');
      let pages: number;
      try {
        pages = await inspectPdf(bytes, config.maxPages);
      } catch (error) {
        await db.query('DELETE FROM documents WHERE id = $1', [id]);
        throw error;
      }
      await db.query('UPDATE documents SET ready = true, page_count = $2 WHERE id = $1', [id, pages]);
      return (await listDocuments(db, user.id, id))[0]!;
    },
  );

  app.get(
    '/documents/:id',
    { schema: { params: Id, response: { 200: DocumentDetail, ...errors } } },
    async (request) => {
      const user = await requireUser(db, request);
      const [document] = await listDocuments(db, user.id, request.params.id);
      if (!document) throw notFound();
      return { ...document, links: await listLinks(db, document.id) };
    },
  );

  // The owner's own copy, used to draw page thumbnails beside reading times.
  app.get('/documents/:id/file', { schema: { params: Id } }, async (request, reply) => {
    const user = await requireUser(db, request);
    const { rows } = await db.query<{ size: number }>(
      'SELECT size FROM documents WHERE id = $1 AND owner_id = $2 AND ready',
      [request.params.id, user.id],
    );
    if (!rows[0]) throw notFound();
    reply.header('content-type', 'application/pdf').header('content-length', rows[0].size);
    return reply.send(readStream(db, request.params.id, async () => true));
  });

  app.delete(
    '/documents/:id',
    { schema: { params: Id, response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      const user = await requireUser(db, request);
      const result = await db.query('DELETE FROM documents WHERE id = $1 AND owner_id = $2', [
        request.params.id,
        user.id,
      ]);
      if (!result.rowCount) throw notFound();
      return reply.status(204).send(null);
    },
  );
};
