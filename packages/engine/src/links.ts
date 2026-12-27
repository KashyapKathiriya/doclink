import type { Db } from './db.js';
import { EngineError, notFound } from './errors.js';
import { hashPassword, newToken } from './security.js';

export type LinkStatus = 'active' | 'expired' | 'revoked';

export type Link = {
  id: string;
  token: string;
  label: string;
  status: LinkStatus;
  hasPasscode: boolean;
  allowDownload: boolean;
  expiresAt: string | null;
  createdAt: string;
  viewCount: number;
  lastViewedAt: string | null;
};

export const linkStatus = (alias: string) =>
  `CASE WHEN ${alias}.revoked_at IS NOT NULL THEN 'revoked'
        WHEN ${alias}.expires_at <= now() THEN 'expired'
        ELSE 'active' END`;

export async function listLinks(db: Db, documentId: string, linkId?: string): Promise<Link[]> {
  const { rows } = await db.query(
    `SELECT l.*, ${linkStatus('l')} AS status,
            count(v.id)::int AS view_count, max(v.last_seen_at) AS last_viewed_at
     FROM links l
     LEFT JOIN views v ON v.link_id = l.id AND v.recorded
     WHERE l.document_id = $1 AND ($2::uuid IS NULL OR l.id = $2)
     GROUP BY l.id
     ORDER BY l.created_at DESC`,
    [documentId, linkId ?? null],
  );
  return rows.map((row) => ({
    id: row.id,
    token: row.token,
    label: row.label,
    status: row.status,
    hasPasscode: row.passcode_hash !== null,
    allowDownload: row.allow_download,
    expiresAt: row.expires_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    viewCount: row.view_count,
    lastViewedAt: row.last_viewed_at?.toISOString() ?? null,
  }));
}

export type LinkSettings = {
  label?: string;
  /** Null removes it. */
  passcode?: string | null;
  expiresAt?: string | null;
  allowDownload?: boolean;
};

export function links(db: Db) {
  async function owned(ownerId: string, linkId: string) {
    const { rows } = await db.query<{ document_id: string; revoked_at: Date | null; label: string; page_count: number }>(
      `SELECT l.document_id, l.revoked_at, l.label, d.page_count FROM links l
       JOIN documents d ON d.id = l.document_id WHERE l.id = $1 AND d.owner_id = $2`,
      [linkId, ownerId],
    );
    if (!rows[0]) throw notFound();
    return rows[0];
  }

  return {
    async create(ownerId: string, documentId: string, settings: LinkSettings & { label: string }) {
      const found = await db.query('SELECT 1 FROM documents WHERE id = $1 AND owner_id = $2 AND ready', [
        documentId,
        ownerId,
      ]);
      if (!found.rowCount) throw notFound();
      const { label, passcode, expiresAt = null, allowDownload = false } = settings;
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO links (document_id, token, label, passcode_hash, expires_at, allow_download)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [documentId, newToken(), label, passcode ? await hashPassword(passcode) : null, expiresAt, allowDownload],
      );
      return (await listLinks(db, documentId, rows[0]!.id))[0]!;
    },

    async update(ownerId: string, linkId: string, settings: LinkSettings) {
      const link = await owned(ownerId, linkId);
      if (link.revoked_at) throw new EngineError(409, 'revoked', 'A revoked link cannot be changed.');
      const changes: [column: string, value: unknown][] = [];
      if (settings.label !== undefined) changes.push(['label', settings.label]);
      if (settings.expiresAt !== undefined) changes.push(['expires_at', settings.expiresAt]);
      if (settings.allowDownload !== undefined) changes.push(['allow_download', settings.allowDownload]);
      if (settings.passcode !== undefined) {
        changes.push(['passcode_hash', settings.passcode ? await hashPassword(settings.passcode) : null]);
      }
      if (changes.length) {
        // Column names come from the list above, never from the caller.
        const set = changes.map(([column], index) => `${column} = $${index + 2}`).join(', ');
        await db.query(`UPDATE links SET ${set} WHERE id = $1`, [linkId, ...changes.map(([, value]) => value)]);
      }
      return (await listLinks(db, link.document_id, linkId))[0]!;
    },

    async revoke(ownerId: string, linkId: string) {
      await owned(ownerId, linkId);
      await db.query('UPDATE links SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1', [linkId]);
    },

    /** The latest visits, with time per page summed over all of them. */
    async report(ownerId: string, linkId: string) {
      const link = await owned(ownerId, linkId);
      const [visits, totals] = await Promise.all([
        db.query(
          `SELECT v.id, v.started_at, v.last_seen_at, v.device,
                  COALESCE(json_agg(json_build_object('page', p.page, 'seconds', p.seconds) ORDER BY p.page)
                           FILTER (WHERE p.page IS NOT NULL), '[]') AS pages
           FROM views v LEFT JOIN view_pages p ON p.view_id = v.id
           WHERE v.link_id = $1 AND v.recorded
           GROUP BY v.id ORDER BY v.started_at DESC LIMIT 100`,
          [linkId],
        ),
        db.query<{ page: number; seconds: number }>(
          `SELECT p.page, sum(p.seconds)::int AS seconds FROM views v JOIN view_pages p ON p.view_id = v.id
           WHERE v.link_id = $1 AND v.recorded GROUP BY p.page ORDER BY p.page`,
          [linkId],
        ),
      ]);
      return {
        label: link.label,
        documentId: link.document_id,
        pageCount: link.page_count,
        totals: totals.rows,
        views: visits.rows.map((row) => ({
          id: row.id as string,
          device: row.device as string,
          pages: row.pages as { page: number; seconds: number }[],
          startedAt: row.started_at.toISOString() as string,
          lastSeenAt: row.last_seen_at.toISOString() as string,
        })),
      };
    },
  };
}
