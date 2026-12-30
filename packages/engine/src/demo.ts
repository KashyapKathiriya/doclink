/**
 * A shared, read-only account with a sample report, so that someone can look around
 * without an invite. Its data is made up again once a day, so dates stay recent.
 */
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { transaction, type Db } from './db.js';
import { limit } from './rateLimit.js';
import { hashPassword, newToken, sha256 } from './security.js';
import { putPart } from './storage.js';
import type { Limits } from './config.js';

const PAGES = [
  ['Website rebuild proposal', 'Prepared for Northwind'],
  ['Scope and timeline', 'Six weeks, in three stages of two weeks each'],
  ['What we will build', 'A faster site that your team can edit without help'],
  ['Cost', 'A fixed price, paid in three parts'],
  ['Next steps', 'Reply to agree a start date'],
] as const;

async function samplePdf() {
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const body = await pdf.embedFont(StandardFonts.Helvetica);
  PAGES.forEach(([title, line], index) => {
    const page = pdf.addPage();
    if (index === 0) page.drawRectangle({ x: 0, y: 500, width: 595, height: 342, color: rgb(0.71, 0.28, 0.17) });
    const top = index === 0 ? 430 : 760;
    page.drawText(title, { x: 56, y: top, size: 30, font: bold });
    page.drawText(line, { x: 56, y: top - 34, size: 14, font: body });
    for (let row = 0; row < 12 - index; row++) {
      const width = row % 4 === 3 ? 250 : 483;
      page.drawRectangle({ x: 56, y: top - 80 - row * 24, width, height: 7, color: rgb(0.86, 0.85, 0.82) });
    }
    page.drawText(`Page ${index + 1}`, { x: 56, y: 40, size: 10, font: body });
  });
  return Buffer.from(await pdf.save());
}

type Visit = { hoursAgo: number; device: 'Computer' | 'Phone or tablet'; seconds: number[] };

const LINKS: { label: string; revoked?: boolean; visits: Visit[] }[] = [
  { label: 'Ravi at Lumen', revoked: true, visits: [] },
  { label: 'Dana at Orbit', visits: [] },
  { label: 'Marcus at Fieldstone', visits: [{ hoursAgo: 49, device: 'Phone or tablet', seconds: [9, 6, 0, 21] }] },
  {
    label: 'Priya at Northwind',
    visits: [
      { hoursAgo: 74, device: 'Computer', seconds: [14, 41, 22, 63, 8] },
      { hoursAgo: 27, device: 'Phone or tablet', seconds: [3, 0, 0, 48] },
      { hoursAgo: 2, device: 'Computer', seconds: [5, 27, 31, 96, 19] },
    ],
  },
];

async function seed(db: Db, limits: Limits) {
  const file = await samplePdf();
  const password = await hashPassword(newToken());
  return transaction(db, async (client) => {
    // Two visitors arriving together must not both build the account.
    await client.query('SELECT pg_advisory_xact_lock(727275)');
    const found = await client.query<{ id: string; fresh: boolean }>(
      `SELECT u.id, EXISTS (
         SELECT 1 FROM documents d WHERE d.owner_id = u.id AND d.seeded_at > now() - interval '24 hours'
       ) AS fresh
       FROM users u WHERE u.demo`,
    );
    if (found.rows[0]?.fresh) return found.rows[0].id;
    const id =
      found.rows[0]?.id ??
      (
        await client.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, name, demo) VALUES ('maya@demo.sentleaf.app', $1, 'Maya', true)
           RETURNING id`,
          [password],
        )
      ).rows[0]!.id;
    await client.query('DELETE FROM documents WHERE owner_id = $1', [id]);
    const document = await client.query<{ id: string }>(
      `INSERT INTO documents (owner_id, name, size, page_count, ready, created_at, seeded_at)
       VALUES ($1, 'Website rebuild proposal.pdf', $2, $3, true, now() - interval '80 hours', now()) RETURNING id`,
      [id, file.length, PAGES.length],
    );
    const documentId = document.rows[0]!.id;
    for (let index = 0; index * limits.partBytes < file.length; index++) {
      await putPart(client, documentId, index, file.subarray(index * limits.partBytes, (index + 1) * limits.partBytes));
    }
    for (const [order, { label, revoked, visits }] of LINKS.entries()) {
      const link = await client.query<{ id: string }>(
        `INSERT INTO links (document_id, token, label, expires_at, revoked_at, created_at)
         VALUES ($1, $2, $3, now() + interval '30 days', CASE WHEN $4 THEN now() END,
                 now() - make_interval(hours => $5)) RETURNING id`,
        [documentId, newToken(), label, revoked ?? false, 79 - order],
      );
      for (const visit of visits) {
        const view = await client.query<{ id: string }>(
          `INSERT INTO views (link_id, key_hash, device, started_at, last_seen_at)
           VALUES ($1, $2, $3, now() - make_interval(hours => $4),
                   now() - make_interval(hours => $4) + make_interval(secs => $5)) RETURNING id`,
          [link.rows[0]!.id, sha256(newToken()), visit.device, visit.hoursAgo, visit.seconds.reduce((a, b) => a + b)],
        );
        for (const [page, seconds] of visit.seconds.entries()) {
          if (seconds) {
            await client.query('INSERT INTO view_pages (view_id, page, seconds) VALUES ($1, $2, $3)', [
              view.rows[0]!.id,
              page + 1,
              seconds,
            ]);
          }
        }
      }
    }
    return id;
  });
}

export function demo(db: Db, limits: Limits) {
  return {
    /** Signs a visitor in to the demo account. The app must refuse its changes. */
    async start(address: string) {
      await limit(db, `demo:${address}`, 30, 3600);
      const userId = await seed(db, limits);
      const session = newToken();
      await db.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
        [sha256(session), userId, 1],
      );
      return { session };
    },
  };
}
