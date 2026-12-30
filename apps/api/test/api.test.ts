import { deflateSync } from 'node:zlib';
import { createEngine } from '@sentleaf/engine';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/build.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://dev:dev@localhost:5432/sentleaf_test',
  INVITE_CODE: 'let-me-in',
  PART_BYTES: '1024',
  MAX_FILE_BYTES: '20000',
  MAX_USER_BYTES: '30000',
});
const engine = createEngine(config.engine);
const { db } = engine;
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  await engine.migrate();
  app = await buildApp({ engine, config });
});
beforeEach(() => db.query('TRUNCATE users, rate_limits CASCADE'));
afterAll(async () => {
  await app.close();
  await engine.close();
});

async function makePdf(pages = 3, withScript = false) {
  const pdf = await PDFDocument.create();
  for (let i = 1; i <= pages; i++) pdf.addPage().drawText(`Page ${i}. ${'words '.repeat(300)}`, { maxWidth: 500 });
  if (withScript) {
    const action = pdf.context.obj({ S: PDFName.of('JavaScript'), JS: PDFString.of('app.alert(1)') });
    pdf.catalog.set(PDFName.of('OpenAction'), action);
  }
  return Buffer.from(await pdf.save());
}

async function signUp(email = 'sender@example.com') {
  const response = await app.inject({
    method: 'POST',
    url: '/v1/auth/signup',
    payload: { name: 'Maya', email, password: 'a long password', inviteCode: 'let-me-in' },
  });
  expect(response.statusCode).toBe(201);
  return { session: response.cookies[0]!.value };
}
type Cookies = Awaited<ReturnType<typeof signUp>>;

async function upload(cookies: Cookies, bytes: Buffer) {
  const created = await app.inject({
    method: 'POST',
    url: '/v1/documents',
    cookies,
    payload: { name: 'proposal.pdf', size: bytes.length },
  });
  if (created.statusCode !== 201) return created;
  const { id, partSize } = created.json();
  for (let i = 0; i * partSize < bytes.length; i++) {
    const part = await app.inject({
      method: 'PUT',
      url: `/v1/documents/${id}/parts/${i}`,
      cookies,
      headers: { 'content-type': 'application/octet-stream' },
      payload: bytes.subarray(i * partSize, (i + 1) * partSize),
    });
    expect(part.statusCode).toBe(204);
  }
  return app.inject({ method: 'POST', url: `/v1/documents/${id}/complete`, cookies });
}

async function share(extra: object = {}) {
  const cookies = await signUp();
  const bytes = await makePdf();
  const document = (await upload(cookies, bytes)).json();
  const link = (
    await app.inject({
      method: 'POST',
      url: `/v1/documents/${document.id}/links`,
      cookies,
      payload: { label: 'Acme', ...extra },
    })
  ).json();
  return { cookies, bytes, document, link };
}

const open = (token: string, payload: object = {}, cookies?: Cookies) =>
  app.inject({ method: 'POST', url: `/v1/view/${token}/open`, payload, ...(cookies && { cookies }) });
const file = (token: string, key: string) =>
  app.inject({ url: `/v1/view/${token}/file`, headers: { 'x-view-key': key } });
const progress = (token: string, key: string, pages: object[]) =>
  app.inject({ method: 'POST', url: `/v1/view/${token}/progress`, headers: { 'x-view-key': key }, payload: { pages } });
const views = async (linkId: string, cookies: Cookies) =>
  (await app.inject({ url: `/v1/links/${linkId}/views`, cookies })).json().views;

describe('accounts', () => {
  it('needs the invite code', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: { name: 'A', email: 'a@example.com', password: 'a long password', inviteCode: 'guess' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('limits repeated logins', async () => {
    const attempt = () =>
      app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'a@example.com', password: 'x' } });
    for (let i = 0; i < 10; i++) expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).statusCode).toBe(429);
  });

  it('rejects writes from another origin', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: { origin: 'https://evil.example' },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('uploads', () => {
  it('rejects files that are not PDFs', async () => {
    const response = await upload(await signUp(), Buffer.from('MZ this is an executable'));
    expect(response.statusCode).toBe(422);
  });

  it('says how to fix a locked PDF', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.context.trailerInfo.Encrypt = pdf.context.register(pdf.context.obj({ Filter: PDFName.of('Standard') }));
    const bytes = Buffer.from(await pdf.save({ useObjectStreams: false }));
    expect((await upload(await signUp(), bytes)).json().message).toMatch(/Print it to a new PDF/);
  });

  it('rejects PDFs that carry scripts, and keeps nothing', async () => {
    const response = await upload(await signUp(), await makePdf(1, true));
    expect(response.json().message).toMatch(/scripts/);
    expect((await db.query('SELECT count(*)::int AS n FROM document_parts')).rows[0].n).toBe(0);
  });

  it('enforces the file size limit and the account quota', async () => {
    const cookies = await signUp();
    const declare = (size: number) =>
      app.inject({ method: 'POST', url: '/v1/documents', cookies, payload: { name: 'a.pdf', size } });
    expect((await declare(20001)).json().code).toBe('too_large');
    expect((await declare(20000)).statusCode).toBe(201);
    expect((await declare(20000)).json().code).toBe('quota');
  });

  it('keeps documents private to their owner', async () => {
    const { cookies, bytes, document, link } = await share();
    const own = await app.inject({ url: `/v1/documents/${document.id}/file`, cookies });
    expect(own.rawPayload.equals(bytes)).toBe(true);
    const other = await signUp('other@example.com');
    const paths = [`documents/${document.id}`, `documents/${document.id}/file`, `links/${link.id}/views`];
    for (const url of paths.map((path) => `/v1/${path}`)) {
      expect((await app.inject({ url, cookies: other })).statusCode).toBe(404);
    }
    const revoke = await app.inject({ method: 'POST', url: `/v1/links/${link.id}/revoke`, cookies: other });
    expect(revoke.statusCode).toBe(404);
  });
});

describe('viewing', () => {
  it('serves the exact bytes and records pages read', async () => {
    const { cookies, bytes, link } = await share();
    const { viewKey } = (await open(link.token)).json();
    expect((await file(link.token, viewKey)).rawPayload.equals(bytes)).toBe(true);

    await db.query("UPDATE views SET started_at = now() - interval '2 minutes'");
    await progress(link.token, viewKey, [{ page: 1, seconds: 30 }, { page: 2, seconds: 9000 }, { page: 99, seconds: 5 }]);
    await progress(link.token, viewKey, [{ page: 1, seconds: 10 }]);

    const [view] = await views(link.id, cookies);
    expect(view.pages[0]).toEqual({ page: 1, seconds: 30 });
    expect(view.pages[1].seconds).toBeLessThanOrEqual(126);
    expect(view.pages).toHaveLength(2);
  });

  it('cuts off an open session as soon as the link is revoked', async () => {
    const { cookies, link } = await share();
    const { viewKey } = (await open(link.token)).json();
    await app.inject({ method: 'POST', url: `/v1/links/${link.id}/revoke`, cookies });
    expect((await file(link.token, viewKey)).statusCode).toBe(410);
    expect((await progress(link.token, viewKey, [])).statusCode).toBe(410);
    expect((await open(link.token)).statusCode).toBe(410);
    const peek = await app.inject({ url: `/v1/view/${link.token}` });
    expect(peek.body).not.toContain('proposal');
  });

  it('closes an expired link', async () => {
    const { link } = await share({ expiresAt: new Date(Date.now() + 60_000).toISOString() });
    expect((await open(link.token)).statusCode).toBe(200);
    await db.query("UPDATE links SET expires_at = now() - interval '1 second'");
    expect((await open(link.token)).statusCode).toBe(410);
  });

  it('asks for the passcode and hides the name until then', async () => {
    const { link } = await share({ passcode: 'mango' });
    const peek = (await app.inject({ url: `/v1/view/${link.token}` })).json();
    expect(peek).toMatchObject({ name: '', pageCount: null, senderName: 'Maya' });
    expect((await open(link.token, { passcode: 'apple' })).statusCode).toBe(403);
    expect((await open(link.token, { passcode: 'mango' })).json().name).toBe('proposal.pdf');
  });

  it('will not serve the file without a key for that link', async () => {
    const { link } = await share();
    expect((await file(link.token, 'made-up')).statusCode).toBe(401);
  });

  it('does not count the sender previewing their own link', async () => {
    const { cookies, link } = await share();
    expect((await open(link.token, {}, cookies)).json().recorded).toBe(false);
    expect(await views(link.id, cookies)).toHaveLength(0);
  });

  it('removes the bytes when the document is deleted', async () => {
    const { cookies, document, link } = await share();
    await app.inject({ method: 'DELETE', url: `/v1/documents/${document.id}`, cookies });
    expect((await open(link.token)).statusCode).toBe(404);
    expect((await db.query('SELECT count(*)::int AS n FROM document_parts')).rows[0].n).toBe(0);
  });
});

describe('hardening', () => {
  it('counts a reload as the same visit, and only advances "last seen" while reading', async () => {
    const { cookies, link } = await share({ passcode: 'mango' });
    const { viewKey } = (await open(link.token, { passcode: 'mango' })).json();
    const again = await open(link.token, { resume: viewKey });
    expect(again.json().viewKey).toBe(viewKey);
    expect(await views(link.id, cookies)).toHaveLength(1);
    await progress(link.token, viewKey, [{ page: 1, seconds: 3 }]);
    await db.query("UPDATE views SET last_seen_at = now() - interval '1 hour'");
    await progress(link.token, viewKey, [{ page: 1, seconds: 3 }]);
    const [view] = await views(link.id, cookies);
    expect(Date.now() - Date.parse(view.lastSeenAt)).toBeGreaterThan(3_000_000);
  });

  it('does not lock out people who get the passcode right', async () => {
    const { link } = await share({ passcode: 'mango' });
    for (let i = 0; i < 15; i++) expect((await open(link.token, { passcode: 'mango' })).statusCode).toBe(200);
    for (let i = 0; i < 10; i++) expect((await open(link.token, { passcode: 'no' })).statusCode).toBe(403);
    expect((await open(link.token, { passcode: 'mango' })).statusCode).toBe(429);
  });

  it('totals reading time over every visit and edits a link', async () => {
    const { cookies, link } = await share();
    for (let i = 0; i < 2; i++) {
      const { viewKey } = (await open(link.token)).json();
      await progress(link.token, viewKey, [{ page: 2, seconds: 4 }]);
    }
    const report = (await app.inject({ url: `/v1/links/${link.id}/views`, cookies })).json();
    expect(report.totals).toEqual([{ page: 2, seconds: 8 }]);
    const edited = await app.inject({
      method: 'PATCH',
      url: `/v1/links/${link.id}`,
      cookies,
      payload: { label: 'New name', passcode: 'papaya', allowDownload: true },
    });
    expect(edited.json()).toMatchObject({ label: 'New name', hasPasscode: true, allowDownload: true });
    expect((await open(link.token)).statusCode).toBe(403);
  });

  it('refuses a part once the file has been accepted', async () => {
    const { cookies, document } = await share();
    const part = await app.inject({
      method: 'PUT',
      url: `/v1/documents/${document.id}/parts/0`,
      cookies,
      headers: { 'content-type': 'application/octet-stream' },
      payload: Buffer.alloc(1024),
    });
    expect(part.statusCode).toBe(404);
  });

  it('rejects an action type hidden behind a reference, and a decompression bomb', async () => {
    const cookies = await signUp();
    const hidden = await PDFDocument.create();
    hidden.addPage();
    const kind = hidden.context.register(PDFName.of('Launch'));
    hidden.catalog.set(PDFName.of('OpenAction'), hidden.context.obj({ S: kind }));
    expect((await upload(cookies, Buffer.from(await hidden.save()))).json().message).toMatch(/launch/);

    const { inspectPdf } = await import('../../../packages/engine/dist/pdf.js');
    await expect(inspectPdf(bomb(300 * 1024 * 1024), 200)).rejects.toThrow(/unpacks|could not be read/);
  });

  it('lets the owner change the password and delete the account', async () => {
    const cookies = await signUp();
    const other = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: 'sender@example.com', password: 'a long password' },
    });
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, cookies, payload });
    expect((await post('/v1/auth/password', { current: 'wrong', next: 'another long one' })).statusCode).toBe(403);
    expect((await post('/v1/auth/password', { current: 'a long password', next: 'another long one' })).statusCode).toBe(204);
    const stale = await app.inject({ url: '/v1/auth/me', cookies: { session: other.cookies[0]!.value } });
    expect(stale.statusCode).toBe(401);
    expect((await post('/v1/auth/delete', { password: 'another long one' })).statusCode).toBe(204);
    expect((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(0);
  });
});

describe('demo', () => {
  const start = async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/auth/demo' });
    expect(response.statusCode).toBe(204);
    return { session: response.cookies[0]!.value };
  };

  it('shows a sample report that nobody can change', async () => {
    const cookies = await start();
    await start();
    const list = (await app.inject({ url: '/v1/documents', cookies })).json();
    expect(list).toHaveLength(1);
    const { links } = (await app.inject({ url: `/v1/documents/${list[0].id}`, cookies })).json();
    expect(links.map((link: { label: string }) => link.label)[0]).toBe('Priya at Northwind');
    expect(await views(links[0].id, cookies)).toHaveLength(3);
    for (const [method, url, payload] of [
      ['POST', '/v1/documents', { name: 'a.pdf', size: 10 }],
      ['DELETE', `/v1/documents/${list[0].id}`, undefined],
      ['POST', `/v1/links/${links[0].id}/revoke`, undefined],
      ['PATCH', `/v1/links/${links[0].id}`, { label: 'x' }],
      ['POST', '/v1/auth/password', { current: 'x', next: 'another long one' }],
    ] as const) {
      expect((await app.inject({ method, url, payload, cookies })).statusCode, url).toBe(403);
    }
    // A visitor can read a sample link, without adding to the report.
    expect((await open(links[0].token)).json().recorded).toBe(false);
    expect(await views(links[0].id, cookies)).toHaveLength(3);
  });
});

/** A small file whose object stream inflates to `size` bytes. */
function bomb(size: number) {
  const data = deflateSync(Buffer.alloc(size, 32));
  const head = `%PDF-1.7\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${data.length} >>\nstream\n`;
  return Buffer.concat([Buffer.from(head), data, Buffer.from('\nendstream\nendobj\ntrailer\n<< >>\n%%EOF')]);
}
