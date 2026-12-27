import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Deps } from '../build.js';
import { currentUser } from '../auth.js';
import { ApiError, notFound } from '../errors.js';
import { linkStatus } from '../queries.js';
import { limit } from '../rateLimit.js';
import { errors, NoContent } from '../schemas.js';
import { newToken, sha256, verifyPassword } from '../security.js';
import { readStream } from '../storage.js';

const Token = z.object({ token: z.string().max(100) });
const ViewKey = z.object({ 'x-view-key': z.string().max(100) });
const SESSION_HOURS = 12;

const gone = () => new ApiError(410, 'link_closed', 'This link is no longer available.');

export const viewerRoutes: FastifyPluginAsyncZod<Deps> = async (app, { db }) => {
  async function activeLink(token: string) {
    const { rows } = await db.query(
      `SELECT l.id, l.passcode_hash, l.allow_download, ${linkStatus('l')} AS status,
              d.id AS document_id, d.name, d.size, d.page_count, d.owner_id, u.email AS sender, u.name AS sender_name
       FROM links l
       JOIN documents d ON d.id = l.document_id
       JOIN users u ON u.id = d.owner_id
       WHERE l.token = $1`,
      [token],
    );
    const link = rows[0];
    if (!link) throw notFound();
    if (link.status !== 'active') throw gone();
    return link;
  }

  /** Every call made with a view key checks the link again, so revoking takes effect at once. */
  async function activeView(token: string, request: FastifyRequest) {
    const link = await activeLink(token);
    const { rows } = await db.query<{ id: string; recorded: boolean; elapsed: number }>(
      `SELECT id, recorded, extract(epoch FROM now() - started_at)::int AS elapsed FROM views
       WHERE key_hash = $1 AND link_id = $2 AND started_at > now() - make_interval(hours => $3)`,
      [sha256(String(request.headers['x-view-key'])), link.id, SESSION_HOURS],
    );
    if (!rows[0]) throw new ApiError(401, 'view_expired', 'Reload the page to continue reading.');
    return { link, view: rows[0] };
  }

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
    async (request) => {
      const link = await activeLink(request.params.token);
      // The file name and length stay private until the passcode is given.
      return {
        name: link.passcode_hash ? 'Protected document' : link.name,
        pageCount: link.passcode_hash ? null : link.page_count,
        sender: link.sender,
        senderName: link.sender_name,
        needsPasscode: link.passcode_hash !== null,
      };
    },
  );

  // Opening is a POST so that mail scanners and link previews do not count as readers.
  app.post(
    '/view/:token/open',
    {
      schema: {
        params: Token,
        body: z.object({ passcode: z.string().max(100).optional() }),
        response: {
          200: z.object({
            viewKey: z.string(),
            name: z.string(),
            pageCount: z.number().int(),
            allowDownload: z.boolean(),
            recorded: z.boolean(),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const link = await activeLink(request.params.token);
      await limit(db, `open:${link.id}`, 200, 3600);
      if (link.passcode_hash) {
        await limit(db, `passcode:${link.id}`, 20, 900);
        if (!(await verifyPassword(request.body.passcode ?? '', link.passcode_hash))) {
          throw new ApiError(403, 'bad_passcode', 'That passcode is not right.');
        }
      }
      const key = newToken();
      const user = await currentUser(db, request);
      // Senders checking their own link are not counted.
      const recorded = user?.id !== link.owner_id;
      const device = /Mobi|Android|iPhone|iPad/.test(request.headers['user-agent'] ?? '') ? 'Phone or tablet' : 'Computer';
      await db.query('INSERT INTO views (link_id, key_hash, recorded, device) VALUES ($1, $2, $3, $4)', [
        link.id,
        sha256(key),
        recorded,
        device,
      ]);
      return {
        viewKey: key,
        name: link.name,
        pageCount: link.page_count,
        allowDownload: link.allow_download,
        recorded,
      };
    },
  );

  app.get(
    '/view/:token/file',
    { schema: { params: Token, headers: ViewKey } },
    async (request, reply) => {
      const { link } = await activeView(request.params.token, request);
      const stillAllowed = async () => {
        const { rows } = await db.query(`SELECT ${linkStatus('links')} AS status FROM links WHERE id = $1`, [link.id]);
        return rows[0]?.status === 'active';
      };
      reply.header('content-type', 'application/pdf').header('content-length', link.size);
      return reply.send(readStream(db, link.document_id, stillAllowed));
    },
  );

  app.post(
    '/view/:token/progress',
    {
      schema: {
        params: Token,
        headers: ViewKey,
        body: z.object({
          pages: z
            .array(z.object({ page: z.number().int().min(1), seconds: z.number().int().min(0).max(43200) }))
            .max(200),
        }),
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      const { link, view } = await activeView(request.params.token, request);
      await db.query('UPDATE views SET last_seen_at = now() WHERE id = $1', [view.id]);
      // Totals are cumulative, so a repeated or late report changes nothing.
      // No page can have been read for longer than the session has been open.
      const pages = new Map<number, number>();
      for (const { page, seconds } of request.body.pages) {
        if (page <= link.page_count) pages.set(page, Math.min(seconds, view.elapsed + 5));
      }
      await db.query(
        `INSERT INTO view_pages (view_id, page, seconds)
         SELECT $1, * FROM unnest($2::int[], $3::int[])
         ON CONFLICT (view_id, page) DO UPDATE SET seconds = GREATEST(view_pages.seconds, EXCLUDED.seconds)`,
        [view.id, [...pages.keys()], [...pages.values()]],
      );
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/view/:token/report',
    {
      schema: {
        params: Token,
        body: z.object({ reason: z.string().trim().min(5).max(1000) }),
        response: { 204: NoContent, ...errors },
      },
    },
    async (request, reply) => {
      const link = await activeLink(request.params.token);
      await limit(db, `report:${request.ip}`, 5, 3600);
      await limit(db, `report-link:${link.id}`, 20, 3600);
      await db.query('INSERT INTO reports (link_id, reason) VALUES ($1, $2)', [link.id, request.body.reason]);
      return reply.status(204).send(null);
    },
  );
};
