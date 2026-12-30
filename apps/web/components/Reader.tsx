'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useLayoutEffect, useState } from 'react';
import { displayName } from '@/lib/format';
import { openPdf, scrollToPage, Sheet } from './pdf';
import { mainPage, useReadingTime, type Ending } from './useReadingTime';

type Props = {
  token: string;
  viewKey: string;
  name: string;
  allowDownload: boolean;
  recorded: boolean;
  sender: string;
  senderName: string;
  onEnd: (ending: Ending) => void;
};

export function Reader({ token, viewKey, name, allowDownload, recorded, sender, senderName, onEnd }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [download, setDownload] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [current, setCurrent] = useState(1);
  const [wide, setWide] = useState(false);
  useReadingTime(token, viewKey, onEnd);

  // The opening screen may have been scrolled; the document starts at its first page.
  // Braces matter: newer browsers return a promise from scrollTo, which React would take for a cleanup.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const update = () => {
      const page = mainPage();
      if (page) setCurrent(page);
    };
    const keys = (event: KeyboardEvent) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (!step || event.altKey || event.metaKey || event.ctrlKey) return;
      if ((event.target as HTMLElement).matches('input, textarea, select')) return;
      scrollToPage((mainPage() ?? 1) + step);
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('keydown', keys);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let url = '';
    let destroy: (() => Promise<void>) | undefined;
    setError('');
    (async () => {
      const response = await fetch(`/api/v1/view/${token}/file`, { headers: { 'x-view-key': viewKey } });
      if (response.status === 401) return onEnd('expired');
      if (response.status === 404 || response.status === 410) return onEnd('closed');
      if (!response.ok) throw new Error();
      const bytes = await response.arrayBuffer();
      if (cancelled) return;
      if (allowDownload) {
        url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        setDownload(url);
      }
      const task = await openPdf(bytes);
      if (cancelled) return void task.destroy();
      destroy = () => task.destroy();
      const loaded = await task.promise;
      if (!cancelled) setPdf(loaded);
    })().catch(() => {
      if (!cancelled) setError('The document could not be loaded.');
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      void destroy?.();
    };
  }, [token, viewKey, allowDownload, onEnd, attempt]);

  return (
    <>
      <title>{`${displayName(name)} · Sentleaf`}</title>
      <header className="reader-head">
        <div className="inner">
          <h1>{displayName(name)}</h1>
          {pdf && (
            <span className="count">
              {current} of {pdf.numPages}
            </span>
          )}
          {pdf && (
            <button className="line zoom" aria-pressed={wide} onClick={() => setWide(!wide)}>
              {wide ? 'Fit page' : 'Zoom in'}
            </button>
          )}
          {download && (
            <a className="button line" href={download} download={name}>
              Download
            </a>
          )}
        </div>
        <div className="meter">
          <span style={{ width: pdf ? `${(current / pdf.numPages) * 100}%` : 0 }} />
        </div>
      </header>
      {!recorded && <p className="own muted small">This visit is not counted. A sender’s own visits and demo links stay out of the report.</p>}
      <div className={wide ? 'sheets wide' : 'sheets'}>
        {error && (
          <div className="stack center">
            <p className="error" role="alert">
              {error}
            </p>
            <button onClick={() => setAttempt(attempt + 1)}>Try again</button>
          </div>
        )}
        {!pdf && !error && <div className="sheet skeleton" style={{ aspectRatio: 0.707 }} role="status" aria-label="Loading the document" />}
        {pdf && Array.from({ length: pdf.numPages }, (_, index) => <Sheet key={index} pdf={pdf} number={index + 1} reading />)}
      </div>
      {pdf && (
        <div className="ending">
          <p>That is the end.</p>
          <a className="button line" href={`mailto:${sender}?subject=${encodeURIComponent(displayName(name))}`}>
            Reply to {senderName || sender}
          </a>
        </div>
      )}
    </>
  );
}
