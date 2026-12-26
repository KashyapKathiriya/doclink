import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { requireUser } from '../auth.js';
import { ApiError, notFound } from '../errors.js';
import { listLinks } from '../queries.js';
import { errors, Id, Link, NoContent, View } from '../schemas.js';
import { hashPassword, newToken } from '../security.js';

const expiresAt = z.iso
  .datetime({ offset: true })
  .refine((value) => Date.parse(value) > Date.now(), 'must be in the future')
  .nullable();

export const linkRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db }) => {
  async function ownedLink(ownerId: string, linkId: string) {
    const { rows } = await db.query<{ document_id: string; revoked_at: Date | null }>(
      `SELECT l.document_id, l.revoked_at FROM links l JOIN documents d ON d.id = l.document_id
       WHERE l.id = $1 AND d.owner_id = $2`,
      [linkId, ownerId],
    );
    if (!rows[0]) throw notFound();
    return rows[0];
  }

  app.post(
    '/documents/:id/links',
    {
      schema: {
        params: Id,
        body: z.object({
          label: z.string().trim().min(1).max(100),
          passcode: z.string().min(4).max(100).nullable().default(null),
          expiresAt: expiresAt.default(null),
          allowDownload: z.boolean().default(false),
        }),
        response: { 201: Link, ...errors },
      },
    },
    async (request, reply) => {
      const user = await requireUser(db, request);
      const { id } = request.params;
      const owned = await db.query('SELECT 1 FROM documents WHERE id = $1 AND owner_id = $2 AND ready', [id, user.id]);
      if (!owned.rowCount) throw notFound();
      const { label, passcode, expiresAt, allowDownload } = request.body;
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO links (document_id, token, label, passcode_hash, expires_at, allow_download)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [id, newToken(), label, passcode ? await hashPassword(passcode) : null, expiresAt, allowDownload],
      );
      return reply.status(201).send((await listLinks(db, id, rows[0]!.id))[0]!);
    },
  );

  app.patch(
    '/links/:id',
    {
      schema: {
        params: Id,
        body: z.object({ expiresAt }),
        response: { 200: Link, ...errors },
      },
    },
    async (request) => {
      const user = await requireUser(db, request);
      const link = await ownedLink(user.id, request.params.id);
      if (link.revoked_at) throw new ApiError(409, 'revoked', 'A revoked link cannot be changed.');
      await db.query('UPDATE links SET expires_at = $2 WHERE id = $1', [request.params.id, request.body.expiresAt]);
      return (await listLinks(db, link.document_id, request.params.id))[0]!;
    },
  );

  app.post(
    '/links/:id/revoke',
    { schema: { params: Id, response: { 204: NoContent, ...errors } } },
    async (request, reply) => {
      const user = await requireUser(db, request);
      await ownedLink(user.id, request.params.id);
      await db.query('UPDATE links SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1', [request.params.id]);
      return reply.status(204).send(null);
    },
  );

  app.get(
    '/links/:id/views',
    {
      schema: {
        params: Id,
        response: {
          200: z.object({ label: z.string(), documentId: z.uuid(), pageCount: z.number().int(), views: z.array(View) }),
          ...errors,
        },
      },
    },
    async (request) => {
      const user = await requireUser(db, request);
      const { document_id } = await ownedLink(user.id, request.params.id);
      const info = await db.query<{ label: string; page_count: number }>(
        'SELECT l.label, d.page_count FROM links l JOIN documents d ON d.id = l.document_id WHERE l.id = $1',
        [request.params.id],
      );
      const { rows } = await db.query(
        `SELECT v.id, v.started_at, v.last_seen_at, v.device,
                COALESCE(json_agg(json_build_object('page', p.page, 'seconds', p.seconds) ORDER BY p.page)
                         FILTER (WHERE p.page IS NOT NULL), '[]') AS pages
         FROM views v LEFT JOIN view_pages p ON p.view_id = v.id
         WHERE v.link_id = $1 AND v.recorded
         GROUP BY v.id ORDER BY v.started_at DESC LIMIT 100`,
        [request.params.id],
      );
      return {
        label: info.rows[0]!.label,
        documentId: document_id,
        pageCount: info.rows[0]!.page_count,
        views: rows.map((row) => ({
          id: row.id,
          device: row.device,
          pages: row.pages,
          startedAt: row.started_at.toISOString(),
          lastSeenAt: row.last_seen_at.toISOString(),
        })),
      };
    },
  );
};
