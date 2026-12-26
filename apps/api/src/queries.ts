import type { Db } from './db.js';

export const linkStatus = (alias: string) =>
  `CASE WHEN ${alias}.revoked_at IS NOT NULL THEN 'revoked'
        WHEN ${alias}.expires_at <= now() THEN 'expired'
        ELSE 'active' END`;

const iso = (date: Date | null) => date?.toISOString() ?? null;

export async function listDocuments(db: Db, ownerId: string, documentId?: string) {
  const { rows } = await db.query(
    `SELECT d.id, d.name, d.size, d.page_count, d.created_at,
            count(DISTINCT l.id)::int AS link_count,
            count(v.id)::int AS view_count
     FROM documents d
     LEFT JOIN links l ON l.document_id = d.id
     LEFT JOIN views v ON v.link_id = l.id AND v.recorded
     WHERE d.owner_id = $1 AND d.ready AND ($2::uuid IS NULL OR d.id = $2)
     GROUP BY d.id
     ORDER BY d.created_at DESC`,
    [ownerId, documentId ?? null],
  );
  return rows.map((row) => ({
    id: row.id as string,
    name: row.name as string,
    size: row.size as number,
    pageCount: row.page_count as number,
    createdAt: row.created_at.toISOString() as string,
    linkCount: row.link_count as number,
    viewCount: row.view_count as number,
  }));
}

export async function listLinks(db: Db, documentId: string, linkId?: string) {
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
    id: row.id as string,
    token: row.token as string,
    label: row.label as string,
    status: row.status as 'active' | 'expired' | 'revoked',
    hasPasscode: row.passcode_hash !== null,
    allowDownload: row.allow_download as boolean,
    expiresAt: iso(row.expires_at),
    createdAt: row.created_at.toISOString() as string,
    viewCount: row.view_count as number,
    lastViewedAt: iso(row.last_viewed_at),
  }));
}
