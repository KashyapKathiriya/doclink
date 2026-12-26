'use client';

import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { Logo } from './Icons';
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
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      const task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        // Copied from the pdfjs-dist package by scripts/copy-pdfjs.mjs.
        standardFontDataUrl: '/pdfjs/standard_fonts/',
        cMapUrl: '/pdfjs/cmaps/',
        wasmUrl: '/pdfjs/wasm/',
      });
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
        {!pdf && !error && <p className="muted">Loading the document</p>}
        {pdf && Array.from({ length: pdf.numPages }, (_, index) => <Sheet key={index} pdf={pdf} number={index + 1} />)}
      </div>
    </>
  );
}

/** One page, drawn only once it is close to the screen. */
function Sheet({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1 / Math.SQRT2);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), {
      rootMargin: '800px',
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let task: RenderTask | undefined;
    let cancelled = false;
    void pdf.getPage(number).then((page) => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setRatio(base.width / base.height);
      if (!near) return;
      const width = box.current!.clientWidth * Math.min(window.devicePixelRatio, 2);
      const viewport = page.getViewport({ scale: width / base.width });
      const target = canvas.current!;
      target.width = viewport.width;
      target.height = viewport.height;
      task = page.render({ canvas: target, viewport });
      task.promise.catch(() => {});
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, number, near]);

  return (
    <div ref={box} className="sheet" data-page={number} style={{ aspectRatio: ratio }}>
      <canvas ref={canvas} role="img" aria-label={`Page ${number}`} />
    </div>
  );
}
