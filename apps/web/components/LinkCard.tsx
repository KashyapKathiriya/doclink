'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { api, unwrap, type Link, type View } from '@/lib/api/client';
import { formatDate, plural } from '@/lib/format';
import { Confirm } from './Confirm';
import { ViewReport } from './ViewReport';

type Props = { link: Link; pdf?: PDFDocumentProxy; onChange: () => Promise<void> };

export function LinkCard({ link, pdf, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<{ pageCount: number; views: View[] }>();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/v/${link.token}`;
  const path = { id: link.id };
  const active = link.status === 'active';

  // Fetched when opened, and again when a refresh shows new activity.
  useEffect(() => {
    if (!open) return;
    unwrap(api.GET('/v1/links/{id}/views', { params: { path: { id: link.id } } })).then(
      setReport,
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
    <article className="card">
      <div className="row">
        <h2>{link.label}</h2>
        <span className={`tag ${link.status}`}>{link.status}</span>
      </div>
      <div className="url">
        <span className="mono" title={url}>
          {url.replace(/^https?:\/\//, '')}
        </span>
        {active && (
          <button onClick={copy} aria-live="polite">
            {copied ? 'Copied' : 'Copy link'}
          </button>
        )}
      </div>
      <ul className="chips">
        <li>
          {link.viewCount
            ? `${plural(link.viewCount, 'view')}, last ${formatDate(link.lastViewedAt!)}`
            : 'Not opened yet'}
        </li>
        <li>{link.expiresAt ? `Expires ${formatDate(link.expiresAt)}` : 'No expiry'}</li>
        {link.hasPasscode && <li>Passcode</li>}
        {link.allowDownload && <li>Download allowed</li>}
      </ul>
      <div className="actions foot">
        {link.viewCount > 0 && (
          <button className="plain" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'Hide views' : 'Show views'}
          </button>
        )}
        {link.status !== 'revoked' && (
          <>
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
            <button className="danger push" onClick={() => setConfirming(true)}>
              Revoke
            </button>
          </>
        )}
      </div>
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
      {open && report && <ViewReport {...report} pdf={pdf} />}
    </article>
  );
}
