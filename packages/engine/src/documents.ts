import type { Limits } from './config.js';
import { transaction, type Db } from './db.js';
import { EngineError, notFound } from './errors.js';
import { inspectPdf } from './pdf.js';
import { listLinks } from './links.js';
import { limit } from './rateLimit.js';
import { putPart, readAll, readStream } from './storage.js';

export type DocumentSummary = {
  id: string;
  name: string;
  size: number;
  pageCount: number;
  createdAt: string;
  linkCount: number;
  viewCount: number;
  lastViewedAt: string | null;
};

export function documents(db: Db, limits: Limits) {
  async function list(ownerId: string, documentId?: string): Promise<DocumentSummary[]> {
    const { rows } = await db.query(
      `SELECT d.id, d.name, d.size, d.page_count, d.created_at,
              count(DISTINCT l.id)::int AS link_count,
              count(v.id)::int AS view_count,
              max(v.last_seen_at) AS last_viewed_at
       FROM documents d
       LEFT JOIN links l ON l.document_id = d.id
       LEFT JOIN views v ON v.link_id = l.id AND v.recorded
       WHERE d.owner_id = $1 AND d.ready AND ($2::uuid IS NULL OR d.id = $2)
       GROUP BY d.id
       ORDER BY COALESCE(max(v.started_at), d.created_at) DESC`,
      [ownerId, documentId ?? null],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      size: row.size,
      pageCount: row.page_count,
      createdAt: row.created_at.toISOString(),
      linkCount: row.link_count,
      viewCount: row.view_count,
      lastViewedAt: row.last_viewed_at?.toISOString() ?? null,
    }));
  }

  return {
    list: (ownerId: string) => list(ownerId),

    async get(ownerId: string, id: string) {
      const [document] = await list(ownerId, id);
      if (!document) throw notFound();
      return { ...document, links: await listLinks(db, id) };
    },

    async startUpload(ownerId: string, name: string, size: number) {
      await limit(db, `upload:${ownerId}`, 30, 3600);
      if (size > limits.maxFileBytes) {
        const mb = Math.floor(limits.maxFileBytes / 1024 / 1024);
        throw new EngineError(413, 'too_large', `Files can be at most ${mb} MB.`);
      }
      const id = await transaction(db, async (client) => {
        // Locking the user row stops parallel uploads from passing the quota together.
        await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [ownerId]);
        await client.query(
          `DELETE FROM documents WHERE owner_id = $1 AND NOT ready AND created_at < now() - interval '1 hour'`,
          [ownerId],
        );
        const used = await client.query<{ total: number }>(
          'SELECT COALESCE(sum(size), 0)::int AS total FROM documents WHERE owner_id = $1',
          [ownerId],
        );
        if (used.rows[0]!.total + size > limits.maxUserBytes) {
          throw new EngineError(413, 'quota', 'You are out of storage. Delete a document to make room.');
        }
        const { rows } = await client.query<{ id: string }>(
          'INSERT INTO documents (owner_id, name, size) VALUES ($1, $2, $3) RETURNING id',
          [ownerId, name, size],
        );
        return rows[0]!.id;
      });
      return { id, partSize: limits.partBytes };
    },

    /** The row lock keeps a part from changing while `finishUpload` is inspecting the file. */
    async addPart(ownerId: string, id: string, index: number, data: Buffer) {
      await transaction(db, async (client) => {
        const { rows } = await client.query<{ size: number }>(
          'SELECT size FROM documents WHERE id = $1 AND owner_id = $2 AND NOT ready FOR UPDATE',
          [id, ownerId],
        );
        if (!rows[0]) throw notFound();
        const { size } = rows[0];
        const count = Math.ceil(size / limits.partBytes);
        const expected = index === count - 1 ? size - index * limits.partBytes : limits.partBytes;
        if (index >= count || data.length !== expected) {
          throw new EngineError(400, 'bad_part', 'That part does not match the declared file size.');
        }
        await putPart(client, id, index, data);
      });
    },

    async finishUpload(ownerId: string, id: string) {
      const outcome = await transaction(db, async (client) => {
        const { rows } = await client.query<{ size: number }>(
          'SELECT size FROM documents WHERE id = $1 AND owner_id = $2 AND NOT ready FOR UPDATE',
          [id, ownerId],
        );
        if (!rows[0]) throw notFound();
        const bytes = await readAll(client, id);
        if (bytes.length !== rows[0].size) throw new EngineError(400, 'incomplete', 'The upload is incomplete.');
        try {
          const pages = await inspectPdf(bytes, limits.maxPages);
          await client.query('UPDATE documents SET ready = true, page_count = $2 WHERE id = $1', [id, pages]);
        } catch (error) {
          // A rejected file is removed, so the delete has to be committed, not rolled back.
          await client.query('DELETE FROM documents WHERE id = $1', [id]);
          return error as Error;
        }
      });
      if (outcome) throw outcome;
      return (await list(ownerId, id))[0]!;
    },

    /** The owner's own copy. */
    async file(ownerId: string, id: string) {
      const { rows } = await db.query<{ size: number }>(
        'SELECT size FROM documents WHERE id = $1 AND owner_id = $2 AND ready',
        [id, ownerId],
      );
      if (!rows[0]) throw notFound();
      return { size: rows[0].size, stream: readStream(db, id, rows[0].size, async () => true) };
    },

    async remove(ownerId: string, id: string) {
      const result = await db.query('DELETE FROM documents WHERE id = $1 AND owner_id = $2', [id, ownerId]);
      if (!result.rowCount) throw notFound();
    },
  };
}
