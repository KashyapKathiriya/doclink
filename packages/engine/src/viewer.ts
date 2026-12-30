import type { Db } from './db.js';
import { EngineError, notFound } from './errors.js';
import { linkStatus } from './links.js';
import { forgive, limit } from './rateLimit.js';
import { newToken, sha256, verifyPassword } from './security.js';
import { readStream } from './storage.js';

const SESSION_HOURS = 12;

const gone = () => new EngineError(410, 'link_closed', 'This link is no longer available.');

export type Device = 'Phone or tablet' | 'Computer';

/** What the recipient of a link can do. No account is involved. */
export function viewer(db: Db) {
  async function activeLink(token: string) {
    const { rows } = await db.query<{
      id: string;
      passcode_hash: string | null;
      allow_download: boolean;
      status: string;
      document_id: string;
      name: string;
      size: number;
      page_count: number;
      owner_id: string;
      demo: boolean;
      sender: string;
      sender_name: string;
    }>(
      `SELECT l.id, l.passcode_hash, l.allow_download, ${linkStatus('l')} AS status,
              d.id AS document_id, d.name, d.size, d.page_count, d.owner_id, u.demo, u.email AS sender, u.name AS sender_name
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

  async function findView(linkId: string, key: string) {
    const { rows } = await db.query<{ id: string; recorded: boolean; elapsed: number }>(
      `SELECT id, recorded, extract(epoch FROM now() - started_at)::int AS elapsed FROM views
       WHERE key_hash = $1 AND link_id = $2 AND started_at > now() - make_interval(hours => $3)`,
      [sha256(key), linkId, SESSION_HOURS],
    );
    return rows[0];
  }

  /** Every call made with a view key checks the link again, so revoking takes effect at once. */
  async function activeView(token: string, key: string) {
    const link = await activeLink(token);
    const view = await findView(link.id, key);
    if (!view) throw new EngineError(401, 'view_expired', 'Your reading session ended.');
    return { link, view };
  }

  return {
    async peek(token: string) {
      const link = await activeLink(token);
      // The file name and length stay private until the passcode is given.
      return {
        name: link.passcode_hash ? '' : link.name,
        pageCount: link.passcode_hash ? null : link.page_count,
        sender: link.sender,
        senderName: link.sender_name,
        needsPasscode: link.passcode_hash !== null,
      };
    },

    /**
     * Starts a visit. A key from earlier in the same visit resumes it, so that reloading
     * the page does not count as a second reader or ask for the passcode again.
     */
    async open(
      token: string,
      input: { passcode?: string; resume?: string },
      reader: { address: string; device: Device; userId?: string },
    ) {
      const link = await activeLink(token);
      const details = {
        name: link.name,
        pageCount: link.page_count,
        allowDownload: link.allow_download,
        sender: link.sender,
        senderName: link.sender_name,
      };
      if (input.resume) {
        const view = await findView(link.id, input.resume);
        if (view) return { ...details, viewKey: input.resume, recorded: view.recorded };
        // Never a new visit without the reader choosing to open it again.
        if (!input.passcode) {
          throw new EngineError(401, 'view_expired', 'Your reading session ended.');
        }
      }
      await limit(db, `open:${link.id}:${reader.address}`, 60, 3600);
      await limit(db, `open:${link.id}`, 500, 3600);
      if (link.passcode_hash) {
        const keys = [`passcode:${link.id}:${reader.address}`, `passcode:${link.id}`] as const;
        await limit(db, keys[0], 10, 900);
        await limit(db, keys[1], 100, 900);
        if (!(await verifyPassword(input.passcode ?? '', link.passcode_hash))) {
          throw new EngineError(403, 'bad_passcode', 'That passcode is not right.');
        }
        for (const key of keys) await forgive(db, key);
      }
      const viewKey = newToken();
      // Senders checking their own link are not counted, and demo links keep their sample report.
      const recorded = !link.demo && reader.userId !== link.owner_id;
      await db.query('INSERT INTO views (link_id, key_hash, recorded, device) VALUES ($1, $2, $3, $4)', [
        link.id,
        sha256(viewKey),
        recorded,
        reader.device,
      ]);
      return { ...details, viewKey, recorded };
    },

    async file(token: string, key: string) {
      const { link } = await activeView(token, key);
      const stillAllowed = async () => {
        const { rows } = await db.query(`SELECT ${linkStatus('links')} AS status FROM links WHERE id = $1`, [link.id]);
        return rows[0]?.status === 'active';
      };
      return { size: link.size, stream: readStream(db, link.document_id, link.size, stillAllowed) };
    },

    /**
     * Totals are cumulative, so a repeated or late report changes nothing. No page can
     * have been read for longer than the session has been open. "Last seen" moves only
     * when reading time grows, so a forgotten tab does not look like a current reader.
     */
    async progress(token: string, key: string, report: { page: number; seconds: number }[]) {
      const { link, view } = await activeView(token, key);
      const pages = new Map<number, number>();
      for (const { page, seconds } of report) {
        if (page <= link.page_count) pages.set(page, Math.min(seconds, view.elapsed + 5));
      }
      if (!pages.size) return;
      await db.query(
        `WITH grown AS (
           INSERT INTO view_pages AS p (view_id, page, seconds)
           SELECT $1, * FROM unnest($2::int[], $3::int[])
           ON CONFLICT (view_id, page) DO UPDATE SET seconds = EXCLUDED.seconds WHERE p.seconds < EXCLUDED.seconds
           RETURNING 1
         )
         UPDATE views SET last_seen_at = now() WHERE id = $1 AND EXISTS (SELECT 1 FROM grown)`,
        [view.id, [...pages.keys()], [...pages.values()]],
      );
    },

    async report(token: string, reason: string, address: string) {
      const link = await activeLink(token);
      await limit(db, `report:${address}`, 5, 3600);
      await limit(db, `report-link:${link.id}`, 20, 3600);
      await db.query('INSERT INTO reports (link_id, reason) VALUES ($1, $2)', [link.id, reason]);
    },
  };
}
