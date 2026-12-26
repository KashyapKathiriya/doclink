'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useState, type FormEvent } from 'react';
import { Header } from '@/components/Header';
import { LinkCard } from '@/components/LinkCard';
import { useLoad } from '@/components/useLoad';
import { api, unwrap } from '@/lib/api/client';
import { formatSize, plural } from '@/lib/format';

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const load = useCallback(() => unwrap(api.GET('/v1/documents/{id}', { params: { path: { id } } })), [id]);
  const { data, error, reload } = useLoad(load);
  const [formError, setFormError] = useState('');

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
    if (!window.confirm('Delete this document, its links and its view history?')) return;
    await unwrap(api.DELETE('/v1/documents/{id}', { params: { path: { id } } }));
    router.push('/documents');
  }

  return (
    <main className="page">
      <Header />
      {error && <p className="error">{error}</p>}
      {data && (
        <>
          <h1>{data.name}</h1>
          <p className="muted">
            {plural(data.pageCount, 'page')}, {formatSize(data.size)}
          </p>

          <h2>New link</h2>
          <form className="card" onSubmit={createLink}>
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
            <button>Create link</button>
          </form>

          <div className="row">
            <h2>Links</h2>
            <button className="plain" onClick={reload}>
              Refresh
            </button>
          </div>
          {data.links.length === 0 && <p className="muted">No links yet. Make one for each person you send this to.</p>}
          {data.links.map((link) => (
            <LinkCard key={link.id} link={link} onChange={reload} />
          ))}

          <p style={{ marginTop: 32 }}>
            <button className="danger" onClick={remove}>
              Delete document
            </button>
          </p>
        </>
      )}
    </main>
  );
}
