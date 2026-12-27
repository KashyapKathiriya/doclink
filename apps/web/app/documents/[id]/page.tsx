'use client';

import NextLink from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useState, type FormEvent } from 'react';
import { Confirm } from '@/components/Confirm';
import { Header } from '@/components/Header';
import { LinkReport } from '@/components/LinkReport';
import { ExpiryOptions, expiryFromDays } from '@/components/LinkSettings';
import { useAction } from '@/components/useAction';
import { useLoad } from '@/components/useLoad';
import { usePageTitles } from '@/components/usePageTitles';
import { useOwnPdf } from '@/components/usePdf';
import { api, unwrap, type Link } from '@/lib/api/client';
import { displayName, formatSize, plural } from '@/lib/format';

/** Up to this many links are tabs. More than that becomes a menu, so they cannot bury the report. */
const MAX_TABS = 4;

const note = (link: Link) =>
  link.status !== 'active' ? link.status : link.viewCount ? plural(link.viewCount, 'visit') : 'not opened';

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const load = useCallback(() => unwrap(api.GET('/v1/documents/{id}', { params: { path: { id } } })), [id]);
  const { data, error, reload } = useLoad(load);
  const { pdf, failed } = useOwnPdf(id);
  const titles = usePageTitles(pdf);
  // A link's id, or 'new' for the form. Until chosen, the newest link is shown.
  const [chosen, setChosen] = useState<string>();
  const [created, setCreated] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const creation = useAction();
  const removal = useAction();

  const link = chosen === 'new' ? undefined : (data?.links.find((item) => item.id === chosen) ?? data?.links[0]);

  function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void creation.run(async () => {
      const made = await unwrap(
        api.POST('/v1/documents/{id}/links', {
          params: { path: { id } },
          body: {
            label: String(form.get('label')),
            passcode: String(form.get('passcode')) || null,
            expiresAt: expiryFromDays(Number(form.get('days'))),
            allowDownload: form.get('allowDownload') === 'on',
          },
        }),
      );
      await reload();
      setCreated(made.id);
      setChosen(made.id);
      window.scrollTo(0, 0);
    });
  }

  const remove = () =>
    removal.run(async () => {
      await unwrap(api.DELETE('/v1/documents/{id}', { params: { path: { id } } }));
      router.push('/documents');
    });

  return (
    <>
      <title>{data ? `${displayName(data.name)} · Sentleaf` : 'Sentleaf'}</title>
      <Header />
      <main className="page">
        {error && (
          <div className="stack">
            <p className="error" role="alert">
              {error}
            </p>
            <NextLink href="/documents">Back to your documents</NextLink>
          </div>
        )}
        {!data && !error && <div className="skeleton" style={{ height: 260 }} role="status" aria-label="Loading" />}
        {data && (
          <>
            {data.links.length > MAX_TABS ? (
              <div className="switcher">
                <label>
                  Sent to
                  <select value={link?.id ?? 'new'} onChange={(event) => setChosen(event.target.value)}>
                    {!link && <option value="new">New link</option>}
                    {data.links.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label} ({note(item)})
                      </option>
                    ))}
                  </select>
                </label>
                <button className="line" onClick={() => setChosen('new')}>
                  New link
                </button>
              </div>
            ) : (
              data.links.length > 0 && (
                <div className="tabs" role="group" aria-label="Links for this document">
                  {data.links.map((item) => (
                    <button key={item.id} title={item.label} aria-pressed={item.id === link?.id} onClick={() => setChosen(item.id)}>
                      {item.label}
                    </button>
                  ))}
                  <button aria-pressed={!link} onClick={() => setChosen('new')}>
                    New link
                  </button>
                </div>
              )
            )}

            {link ? (
              <LinkReport
                key={link.id}
                link={link}
                documentName={displayName(data.name)}
                pageCount={data.pageCount}
                pdf={pdf}
                pdfFailed={failed}
                titles={titles}
                fresh={link.id === created}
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
                    Name or company (only you see this)
                    <input name="label" placeholder="Priya at Northwind" maxLength={100} required />
                  </label>
                  <label>
                    Passcode (optional)
                    <input name="passcode" minLength={4} maxLength={100} autoComplete="off" />
                  </label>
                  <label>
                    Expires
                    <select name="days" defaultValue="30">
                      <ExpiryOptions />
                    </select>
                  </label>
                  <label className="check">
                    <input name="allowDownload" type="checkbox" /> Show a download button
                  </label>
                  {creation.error && (
                    <p className="error" role="alert">
                      {creation.error}
                    </p>
                  )}
                  <button disabled={creation.busy}>Create link</button>
                </form>
              </div>
            )}

            <div className="under">
              <button className="text" onClick={() => setDeleting(true)}>
                Delete document
              </button>
              {deleting && (
                <Confirm
                  question="Delete this document?"
                  detail="The file, every link to it and the visit history are removed. This cannot be undone."
                  action="Yes, delete"
                  onConfirm={() => void remove()}
                  onCancel={() => setDeleting(false)}
                />
              )}
              {removal.error && (
                <p className="error" role="alert">
                  {removal.error}
                </p>
              )}
            </div>
          </>
        )}
      </main>
    </>
  );
}
