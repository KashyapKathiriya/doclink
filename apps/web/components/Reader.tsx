'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { Logo } from './Icons';
import { openPdf, Sheet } from './pdf';
import { mainPage, useReadingTime } from './useReadingTime';

type Props = {
  token: string;
  viewKey: string;
  name: string;
  allowDownload: boolean;
  recorded: boolean;
  onClosed: () => void;
};

export function Reader({ token, viewKey, name, allowDownload, recorded, onClosed }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [download, setDownload] = useState('');
  const [error, setError] = useState('');
  const [current, setCurrent] = useState(1);
  useReadingTime(token, viewKey, onClosed);

  useEffect(() => {
    const update = () => {
      const page = mainPage();
      if (page) setCurrent(page);
    };
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let url = '';
    let destroy: (() => Promise<void>) | undefined;
    (async () => {
      const response = await fetch(`/api/v1/view/${token}/file`, { headers: { 'x-view-key': viewKey } });
      if (!response.ok) return onClosed();
      const bytes = await response.arrayBuffer();
      if (cancelled) return;
      if (allowDownload) {
        url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        setDownload(url);
      }
      const task = await openPdf(bytes);
      destroy = () => task.destroy();
      const loaded = await task.promise;
      if (!cancelled) setPdf(loaded);
    })().catch(() => {
      if (!cancelled) setError('The document could not be shown. Reload the page to try again.');
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      void destroy?.();
    };
  }, [token, viewKey, allowDownload, onClosed]);

  return (
    <>
      <header className="reader-head">
        <div className="inner">
          <Logo />
          <strong>{name}</strong>
          {pdf && (
            <span className="mono muted">
              {current} / {pdf.numPages}
            </span>
          )}
          {download && (
            <a className="button plain" href={download} download={name}>
              Download
            </a>
          )}
        </div>
        <div className="meter">
          <span style={{ width: pdf ? `${(current / pdf.numPages) * 100}%` : 0 }} />
        </div>
      </header>
      {!recorded && <p className="notice muted">You are signed in as the sender, so this view is not counted.</p>}
      <div className="sheets">
        {error && <p className="error">{error}</p>}
        {!pdf && !error && <div className="sheet skeleton" style={{ aspectRatio: 0.707 }} aria-label="Loading" />}
        {pdf && Array.from({ length: pdf.numPages }, (_, index) => <Sheet key={index} pdf={pdf} number={index + 1} tracked />)}
      </div>
    </>
  );
}
