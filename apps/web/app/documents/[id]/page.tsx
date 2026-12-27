'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useState, type FormEvent } from 'react';
import { Confirm } from '@/components/Confirm';
import { Header } from '@/components/Header';
import { LinkReport } from '@/components/LinkReport';
import { useLoad } from '@/components/useLoad';
import { usePageTitles } from '@/components/usePageTitles';
import { useOwnPdf } from '@/components/usePdf';
import { api, unwrap } from '@/lib/api/client';
import { displayName, formatSize, plural } from '@/lib/format';

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const load = useCallback(() => unwrap(api.GET('/v1/documents/{id}', { params: { path: { id } } })), [id]);
  const { data, error, reload } = useLoad(load);
  const pdf = useOwnPdf(id);
  const titles = usePageTitles(pdf);
  // A link's id, or 'new' for the form. Until chosen, the newest link is shown.
  const [chosen, setChosen] = useState<string>();
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const link = chosen === 'new' ? undefined : (data?.links.find((item) => item.id === chosen) ?? data?.links[0]);

  async function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const days = Number(form.get('days'));
    setFormError('');
    try {
      const created = await unwrap(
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
      await reload();
      setChosen(created.id);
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
    <>
      <Header />
      <main className="page">
        {error && <p className="error">{error}</p>}
        {!data && !error && <div className="skeleton" style={{ height: 260 }} aria-label="Loading" />}
        {data && (
          <>
            {data.links.length > 0 && (
              <div className="tabs" role="group" aria-label="Links for this document">
                {data.links.map((item) => (
                  <button key={item.id} aria-pressed={item.id === link?.id} onClick={() => setChosen(item.id)}>
                    {item.label}
                  </button>
                ))}
                <button aria-pressed={!link} onClick={() => setChosen('new')}>
                  New link
                </button>
              </div>
            )}

            {link ? (
              <LinkReport
                key={link.id}
                link={link}
                documentName={displayName(data.name)}
                pageCount={data.pageCount}
                pdf={pdf}
                titles={titles}
                onChange={reload}
              />
            ) : (
              <div className="composer">
                <h1>Who is this going to?</h1>
                <p className="byline">
                  {displayName(data.name)} · {plural(data.pageCount, 'page')}, {formatSize(data.size)}
                </p>
                <form onSubmit={createLink} style={{ marginTop: 28 }}>
                  <label>
                    Who is it for?
                    <input name="label" placeholder="Priya at Northwind" maxLength={100} required />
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
              </div>
            )}

            <div className="under">
              <button className="text brick" onClick={() => setDeleting(true)}>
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
            </div>
          </>
        )}
      </main>
    </>
  );
}
