import { Readable } from 'node:stream';
import type { Db } from './db.js';

/**
 * File bytes are stored in Postgres, in parts. Deleting a document removes its
 * bytes in the same transaction. To move to object storage, replace this module.
 */
export async function putPart(db: Pick<Db, 'query'>, documentId: string, index: number, data: Buffer) {
  await db.query(
    `INSERT INTO document_parts (document_id, idx, data) VALUES ($1, $2, $3)
     ON CONFLICT (document_id, idx) DO UPDATE SET data = EXCLUDED.data`,
    [documentId, index, data],
  );
}

export async function readAll(db: Pick<Db, 'query'>, documentId: string) {
  const { rows } = await db.query<{ data: Buffer }>(
    'SELECT data FROM document_parts WHERE document_id = $1 ORDER BY idx',
    [documentId],
  );
  return Buffer.concat(rows.map((row) => row.data));
}

/** Streams a file of `size` bytes part by part, asking `stillAllowed` before each one. */
export function readStream(db: Db, documentId: string, size: number, stillAllowed: () => Promise<boolean>) {
  async function* parts() {
    for (let index = 0, sent = 0; sent < size; index++) {
      if (!(await stillAllowed())) throw new Error('access ended during download');
      const { rows } = await db.query<{ data: Buffer }>(
        'SELECT data FROM document_parts WHERE document_id = $1 AND idx = $2',
        [documentId, index],
      );
      // Ending early would leave the client waiting for bytes that will not come.
      if (!rows[0]) throw new Error('document removed during download');
      sent += rows[0].data.length;
      yield rows[0].data;
    }
  }
  return Readable.from(parts(), { objectMode: false });
}
