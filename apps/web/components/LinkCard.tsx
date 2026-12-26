'use client';

import { useEffect, useState } from 'react';
import { api, unwrap, type Link, type View } from '@/lib/api/client';
import { formatDate, formatSeconds, plural } from '@/lib/format';

export function LinkCard({ link, onChange }: { link: Link; onChange: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [views, setViews] = useState<{ pageCount: number; views: View[] }>();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/v/${link.token}`;
  const path = { id: link.id };
  // Fetched when opened, and again when a refresh shows new activity.
  useEffect(() => {
    if (!open) return;
    unwrap(api.GET('/v1/links/{id}/views', { params: { path: { id: link.id } } })).then(
      setViews,
      (cause: Error) => setError(cause.message),
    );
  }, [open, link.id, link.lastViewedAt]);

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
      if (!window.confirm(`Revoke the link for ${link.label}? This cannot be undone.`)) return;
      await unwrap(api.POST('/v1/links/{id}/revoke', { params: { path } }));
      await onChange();
    });

  const expireNowPlus = (days: number | null) =>
    run(async () => {
      const expiresAt = days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString();
      await unwrap(api.PATCH('/v1/links/{id}', { params: { path }, body: { expiresAt } }));
      await onChange();
    });

  return (
    <article className="card">
      <div className="row">
        <strong>{link.label}</strong>
        <span className={`tag ${link.status}`}>{link.status}</span>
      </div>
      <p className="mono">{url}</p>
      <p className="muted">
        {link.viewCount
          ? `${plural(link.viewCount, 'view')}, last on ${formatDate(link.lastViewedAt!)}.`
          : 'Not opened yet.'}{' '}
        {link.expiresAt ? `Expires ${formatDate(link.expiresAt)}.` : 'No expiry.'}
        {link.hasPasscode && ' Passcode required.'}
        {link.allowDownload && ' Download button shown.'}
      </p>
      <div className="actions">
        {link.status === 'active' && <button onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>}
        {link.viewCount > 0 && (
          <button className="plain" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'Hide views' : 'Show views'}
          </button>
        )}
        {link.status !== 'revoked' && (
          <>
            <select
              aria-label={`Change expiry for ${link.label}`}
              style={{ width: 'auto' }}
              value=""
              onChange={(event) => expireNowPlus(event.target.value === 'never' ? null : Number(event.target.value))}
            >
              <option value="" disabled>
                Change expiry
              </option>
              <option value="1">In 1 day</option>
              <option value="7">In 7 days</option>
              <option value="30">In 30 days</option>
              <option value="never">Never</option>
            </select>
            <button className="danger" onClick={revoke}>
              Revoke
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {open && views?.views.map((view) => <ViewSummary key={view.id} view={view} pageCount={views.pageCount} />)}
    </article>
  );
}

function ViewSummary({ view, pageCount }: { view: View; pageCount: number }) {
  const seconds = new Map(view.pages.map((page) => [page.page, page.seconds]));
  const longest = Math.max(1, ...seconds.values());
  const total = view.pages.reduce((sum, page) => sum + page.seconds, 0);
  return (
    <section>
      <p>
        {formatDate(view.startedAt)}
        <span className="muted">
          {' '}
          on a {view.device.toLowerCase()}. Read {seconds.size} of {plural(pageCount, 'page')} in {formatSeconds(total)}.
        </span>
      </p>
      <ul className="pages">
        {Array.from({ length: pageCount }, (_, index) => {
          const time = seconds.get(index + 1) ?? 0;
          return (
            <li key={index}>
              <span>Page {index + 1}</span>
              <span className="track">
                <span className="fill" style={{ width: `${(time / longest) * 100}%` }} />
              </span>
              <span className="time">{time ? formatSeconds(time) : '-'}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
