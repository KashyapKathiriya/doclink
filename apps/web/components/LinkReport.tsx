'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { api, unwrap, type Link, type View } from '@/lib/api/client';
import { formatDate, formatSeconds, plural } from '@/lib/format';
import { Confirm } from './Confirm';
import { Sheet } from './pdf';

type Props = {
  link: Link;
  documentName: string;
  pageCount: number;
  pdf?: PDFDocumentProxy;
  titles: (string | null)[];
  onChange: () => Promise<void>;
};

const timeSpent = (view: View) => view.pages.reduce((sum, page) => sum + page.seconds, 0);

/** What one reader did with the document, and the controls for their link. */
export function LinkReport({ link, documentName, pageCount, pdf, titles, onChange }: Props) {
  const [views, setViews] = useState<View[]>();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/v/${link.token}`;
  const path = { id: link.id };

  useEffect(() => {
    unwrap(api.GET('/v1/links/{id}/views', { params: { path: { id: link.id } } })).then(
      (report) => setViews(report.views),
      (cause: Error) => setError(cause.message),
    );
  }, [link.id, link.viewCount, link.lastViewedAt]);

  const seconds = Array<number>(pageCount).fill(0);
  for (const view of views ?? []) for (const page of view.pages) seconds[page.page - 1]! += page.seconds;
  const total = seconds.reduce((sum, time) => sum + time, 0);
  const longest = Math.max(...seconds);
  const top = total ? seconds.indexOf(longest) : -1;

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  const copy = () =>
    run(async () => {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });

  const revoke = () =>
    run(async () => {
      setConfirming(false);
      await unwrap(api.POST('/v1/links/{id}/revoke', { params: { path } }));
      await onChange();
    });

  const changeExpiry = (days: number | null) =>
    run(async () => {
      const expiresAt = days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString();
      await unwrap(api.PATCH('/v1/links/{id}', { params: { path }, body: { expiresAt } }));
      await onChange();
    });

  return (
    <article className="report">
      <h1>
        {top >= 0 ? (
          <>
            {link.label} spent longest on <em>{titles[top] ?? `page ${top + 1}`}</em>.
          </>
        ) : link.viewCount ? (
          <>{link.label} has opened it.</>
        ) : (
          <>{link.label} has not opened it yet.</>
        )}
      </h1>
      <p className="byline">
        {documentName}
        {link.viewCount > 0 &&
          ` · opened ${link.viewCount === 1 ? 'once' : `${link.viewCount} times`} · ${formatSeconds(total)} of reading in all`}
      </p>

      <div className="spread">
        <ol className="proofs">
          {seconds.map((time, index) => (
            <li key={index} className={index === top ? 'top' : undefined}>
              <div className="folio">{index + 1}</div>
              {pdf ? <Sheet pdf={pdf} number={index + 1} /> : <div className="sheet skeleton" style={{ aspectRatio: 0.72 }} />}
              <div className="time">{time ? formatSeconds(time) : '—'}</div>
              <div className="name" title={titles[index] ?? undefined}>
                {titles[index] ?? `Page ${index + 1}`}
              </div>
            </li>
          ))}
        </ol>

        <aside className="margin">
          <section>
            <h3>The link</h3>
            <span className="url mono">{url.replace(/^https?:\/\//, '')}</span>
            <div className="row">
              <span className={`tag ${link.status}`}>{link.status}</span>
              {link.status === 'active' && (
                <button onClick={copy} aria-live="polite">
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              )}
            </div>
            <p className="small muted">
              {link.expiresAt ? `Expires ${formatDate(link.expiresAt)}.` : 'No expiry date.'}
              {link.hasPasscode && ' Needs a passcode.'}
              {link.allowDownload && ' Download allowed.'}
            </p>
            {link.status !== 'revoked' && (
              <div className="row">
                <select
                  aria-label={`Change expiry for ${link.label}`}
                  value=""
                  onChange={(event) => changeExpiry(event.target.value === 'never' ? null : Number(event.target.value))}
                >
                  <option value="" disabled>
                    Change expiry
                  </option>
                  <option value="1">In 1 day</option>
                  <option value="7">In 7 days</option>
                  <option value="30">In 30 days</option>
                  <option value="never">Never</option>
                </select>
                <button className="text brick" onClick={() => setConfirming(true)}>
                  Revoke
                </button>
              </div>
            )}
            {confirming && (
              <Confirm
                question="Revoke this link? This cannot be undone."
                action="Yes, revoke"
                onConfirm={revoke}
                onCancel={() => setConfirming(false)}
              />
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </section>

          <section>
            <div className="row">
              <h3>Visits</h3>
              <button className="text" onClick={() => void onChange()}>
                Refresh
              </button>
            </div>
            {views?.length === 0 && <p className="small muted">Visits appear here once the link is opened.</p>}
            <ul className="visits">
              {views?.map((view) => (
                <li key={view.id}>
                  <strong>{formatDate(view.startedAt)}</strong>
                  On a {view.device.toLowerCase()}, {view.pages.length} of {plural(pageCount, 'page')},{' '}
                  {formatSeconds(timeSpent(view))}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </article>
  );
}
