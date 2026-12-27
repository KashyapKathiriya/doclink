'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, unwrap, type Link, type Schemas, type View } from '@/lib/api/client';
import { capitalize, formatDay, formatSeconds, formatWhen, plural } from '@/lib/format';
import { Confirm } from './Confirm';
import { expiryFromDays, LinkSettings } from './LinkSettings';
import { PageStrip } from './PageStrip';
import { Sheet } from './pdf';
import { useAction } from './useAction';

type Props = {
  link: Link;
  documentName: string;
  pageCount: number;
  pdf?: PDFDocumentProxy;
  pdfFailed: boolean;
  titles: (string | null)[];
  fresh: boolean;
  onChange: () => Promise<void>;
};

type Report = { totals: Schemas['View']['pages']; views: View[] };

/** Beyond this many pages, the ones nobody opened are folded away. Before any reading, only the first few show. */
const FOLD_AFTER = 12;
const PREVIEW = 8;

const timeSpent = (view: View) => view.pages.reduce((sum, page) => sum + page.seconds, 0);

/** A label such as "Priya, head of design at Northwind" reads as "Priya" in a headline. */
const short = (label: string) => (label.length > 28 ? label.split(/,| at | - | – /)[0]!.trim() || label : label);

/** What one reader did with the document, and the controls for their link. */
export function LinkReport({ link, documentName, pageCount, pdf, pdfFailed, titles, fresh, onChange }: Props) {
  const [report, setReport] = useState<Report>();
  const [loadError, setLoadError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyHelp, setCopyHelp] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [allPages, setAllPages] = useState(false);
  const [allVisits, setAllVisits] = useState(false);
  const { run, busy, error } = useAction();
  const address = useRef<HTMLSpanElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/v/${link.token}`;
  const path = { id: link.id };

  const loadViews = useCallback(async () => {
    try {
      setReport(await unwrap(api.GET('/v1/links/{id}/views', { params: { path: { id: link.id } } })));
      setLoadError('');
    } catch (cause) {
      setLoadError((cause as Error).message);
    }
  }, [link.id]);

  useEffect(() => {
    void loadViews();
  }, [loadViews, link.viewCount, link.lastViewedAt]);

  useEffect(() => {
    if (fresh) copyButton.current?.focus();
  }, [fresh]);

  const seconds = Array<number>(pageCount).fill(0);
  for (const page of report?.totals ?? []) seconds[page.page - 1] = page.seconds;
  const total = seconds.reduce((sum, time) => sum + time, 0);
  const longest = Math.max(...seconds);
  const top = total ? seconds.indexOf(longest) : -1;
  const unread = seconds.filter((time) => !time).length;
  const foldable = pageCount > FOLD_AFTER && unread > 0;
  const hidden = (index: number) => foldable && !allPages && (top >= 0 ? !seconds[index] : index >= PREVIEW);
  const name = short(link.label);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyHelp(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: select the address so it can be copied by hand.
      window.getSelection()?.selectAllChildren(address.current!);
      setCopyHelp(true);
    }
  }

  const revoke = () =>
    run(async () => {
      setConfirming(false);
      await unwrap(api.POST('/v1/links/{id}/revoke', { params: { path } }));
      await onChange();
    });

  const reopen = () =>
    run(async () => {
      await unwrap(api.PATCH('/v1/links/{id}', { params: { path }, body: { expiresAt: expiryFromDays(7) } }));
      await onChange();
    });

  function headline() {
    if (top >= 0) {
      return pageCount === 1 ? (
        <>
          {name} read it for <em>{formatSeconds(total)}</em>.
        </>
      ) : (
        <>
          {name} spent longest on <em>{titles[top] ?? `page ${top + 1}`}</em>.
        </>
      );
    }
    if (link.viewCount) return <>{name} has opened it.</>;
    if (link.status === 'revoked') return <>You closed this link before {name} opened it.</>;
    if (link.status === 'expired') return <>This link expired before {name} opened it.</>;
    if (fresh) {
      return (
        <>
          Your link for <em>{name}</em> is ready.
        </>
      );
    }
    return <>{name} has not opened it yet.</>;
  }

  const state =
    link.status === 'revoked'
      ? 'Revoked'
      : link.status === 'expired'
        ? `Expired ${formatDay(link.expiresAt!)}`
        : link.expiresAt
          ? `Active until ${formatDay(link.expiresAt)}`
          : 'Active, no expiry date';

  const facts = [
    name !== link.label && link.label,
    documentName,
    link.viewCount > 0 && `opened ${link.viewCount === 1 ? 'once' : `${link.viewCount} times`}`,
    link.viewCount > 0 && `${formatSeconds(total)} of reading in all`,
    link.lastViewedAt && `last read ${formatWhen(link.lastViewedAt)}`,
  ].filter(Boolean);

  const views = report?.views ?? [];

  return (
    <article className="report">
      <h1>{headline()}</h1>
      <p className="byline">{facts.join(' · ')}</p>
      {fresh && !link.viewCount && link.status === 'active' && (
        <p className="muted">Paste it into an email or a message. You will see here when it is opened.</p>
      )}

      <div className="spread">
        <section className="panel link-panel" aria-label="The link">
          <h2>The link</h2>
          <span ref={address} className="url mono" title={url}>
            {url.replace(/^https?:\/\//, '')}
          </span>
          {link.status === 'active' && (
            <button ref={copyButton} className="wide" onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
          )}
          <p className="small muted" role="status">
            {copyHelp && 'The address is selected. Press Ctrl+C or Cmd+C to copy it.'}
          </p>
          <p className={`tag ${link.status}`}>{state}</p>
          {(link.hasPasscode || link.allowDownload) && (
            <p className="small muted">
              {[link.hasPasscode && 'Needs a passcode.', link.allowDownload && 'Download allowed.']
                .filter(Boolean)
                .join(' ')}
            </p>
          )}
          {link.status === 'expired' && (
            <button className="wide" disabled={busy} onClick={() => void reopen()}>
              Reopen for 7 days
            </button>
          )}
          {link.status !== 'revoked' && (
            <>
              <LinkSettings link={link} onChange={onChange} />
              <button className="text brick" onClick={() => setConfirming(true)}>
                Revoke link
              </button>
            </>
          )}
          {confirming && (
            <Confirm
              question="Revoke this link?"
              detail={`${name} loses access at once, even if it is open now. This cannot be undone.`}
              action="Yes, revoke"
              onConfirm={() => void revoke()}
              onCancel={() => setConfirming(false)}
            />
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </section>

        <section className="panel visits-panel" aria-label="Visits">
          <div className="row">
            <h2>Visits</h2>
            <button className="text" disabled={busy} onClick={() => void run(async () => Promise.all([onChange(), loadViews()]))}>
              Refresh
            </button>
          </div>
          {loadError && (
            <p className="error" role="alert">
              {loadError}
            </p>
          )}
          {report && !views.length && (
            <p className="small muted">
              {link.status === 'active' ? 'Visits appear here once the link is opened.' : 'Nobody opened this link.'}
            </p>
          )}
          <ul className="visits">
            {views.slice(0, allVisits ? undefined : 5).map((view) => (
              <li key={view.id}>
                <strong>{capitalize(formatWhen(view.startedAt))}</strong>
                On a {view.device.toLowerCase()}, {view.pages.length} of {plural(pageCount, 'page')},{' '}
                {formatSeconds(timeSpent(view))}
              </li>
            ))}
          </ul>
          {views.length > 5 && (
            <button className="text" onClick={() => setAllVisits(!allVisits)}>
              {allVisits ? 'Show fewer' : `Show all ${views.length} visits`}
            </button>
          )}
        </section>

        <div className="pages">
          {pageCount > 6 && top >= 0 && <PageStrip seconds={seconds} names={titles} top={top} />}
          {pdfFailed && <p className="small muted">Page previews could not be loaded. The times are still right.</p>}
          <ol className={`proofs${pageCount === 1 ? ' single' : ''}`}>
            {seconds.map((time, index) =>
              hidden(index) ? null : (
                <li key={index} className={index === top ? 'top' : !time && total ? 'unread' : undefined}>
                  <div className="folio">{index + 1}</div>
                  <div className="stage">
                    {pdf ? (
                      <Sheet pdf={pdf} number={index + 1} />
                    ) : (
                      <div className={pdfFailed ? 'sheet' : 'sheet skeleton'} style={{ aspectRatio: 0.72 }} />
                    )}
                  </div>
                  <div className={time ? 'time' : 'time none'}>{time ? formatSeconds(time) : total ? 'Not opened' : ''}</div>
                  <div className="name" title={titles[index] ?? undefined}>
                    {titles[index] ?? `Page ${index + 1}`}
                  </div>
                </li>
              ),
            )}
          </ol>
          {foldable && (
            <button className="text" onClick={() => setAllPages(!allPages)}>
              {allPages
                ? top >= 0
                  ? 'Show only the pages they read'
                  : 'Show fewer pages'
                : top >= 0
                  ? `Show the ${plural(unread, 'page')} they did not open`
                  : `Show all ${pageCount} pages`}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
