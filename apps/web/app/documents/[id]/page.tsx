'use client';

import NextLink from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useState, type FormEvent } from 'react';
import { Confirm } from '@/components/Confirm';
import { Header } from '@/components/Header';
import { FileIcon } from '@/components/Icons';
import { LinkCard } from '@/components/LinkCard';
import { useLoad } from '@/components/useLoad';
import { useOwnPdf } from '@/components/usePdf';
import { api, unwrap } from '@/lib/api/client';
import { formatSize, plural } from '@/lib/format';

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const load = useCallback(() => unwrap(api.GET('/v1/documents/{id}', { params: { path: { id } } })), [id]);
  const { data, error, reload } = useLoad(load);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const pdf = useOwnPdf(id);

  async function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const days = Number(form.get('days'));
    setFormError('');
    try {
      await unwrap(
        api.POST('/v1/documents/{id}/links', {
          params: { path: { id } },
          body: {
            label: String(form.get('label')),
            passcode: String(form.get('passcode')) || null,
            expiresAt: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
            allowDownload: form.get('allowDownload') === 'on',
          },
        }),
      );
      formElement.reset();
      await reload();
    } catch (cause) {
      setFormError((cause as Error).message);
    }
  }

  async function remove() {
    try {
      await unwrap(api.DELETE('/v1/documents/{id}', { params: { path: { id } } }));
      router.push('/documents');
    } catch (cause) {
      setFormError((cause as Error).message);
    }
  }

  return (
    <main className="page">
      <Header />
      <NextLink href="/documents" className="back">
        All documents
      </NextLink>
      {error && <p className="error">{error}</p>}
      {!data && !error && <div className="card skeleton" style={{ height: 220 }} aria-label="Loading" />}
      {data && (
        <>
          <div className="title">
            <span className="tile">
              <FileIcon />
            </span>
            <div>
              <h1>{data.name}</h1>
              <p className="muted">
                {plural(data.pageCount, 'page')}, {formatSize(data.size)}
              </p>
            </div>
          </div>

          <div className={data.links.length ? 'split has-links' : 'split'}>
            <aside className="stack">
              <form className="card" onSubmit={createLink}>
                <h2>New link</h2>
                <label>
                  Who is it for?
                  <input name="label" placeholder="Acme hiring team" maxLength={100} required />
                </label>
                <label>
                  Passcode (optional)
                  <input name="passcode" minLength={4} maxLength={100} autoComplete="off" />
                </label>
                <label>
                  Expires
                  <select name="days" defaultValue="30">
                    <option value="1">In 1 day</option>
                    <option value="7">In 7 days</option>
                    <option value="30">In 30 days</option>
                    <option value="0">Never</option>
                  </select>
                </label>
                <label className="check">
                  <input name="allowDownload" type="checkbox" /> Show a download button
                </label>
                {formError && (
                  <p className="error" role="alert">
                    {formError}
                  </p>
                )}
                <button className="wide">Create link</button>
              </form>
              <button className="danger" onClick={() => setDeleting(true)}>
                Delete document
              </button>
              {deleting && (
                <Confirm
                  question="Delete the file, its links and history?"
                  action="Yes, delete"
                  onConfirm={remove}
                  onCancel={() => setDeleting(false)}
                />
              )}
            </aside>

            <section className="main stack">
              <div className="row">
                <h2>Links</h2>
                <button className="plain" onClick={reload}>
                  Refresh
                </button>
              </div>
              {data.links.length === 0 && (
                <p className="empty">No links yet. Make one for each person you send this to.</p>
              )}
              {data.links.map((link) => (
                <LinkCard key={link.id} link={link} pdf={pdf} onChange={reload} />
              ))}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
