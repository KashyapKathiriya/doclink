'use client';

import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';

export async function openPdf(bytes: ArrayBuffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  return pdfjs.getDocument({
    data: new Uint8Array(bytes),
    // Copied from the pdfjs-dist package by scripts/copy-pdfjs.mjs.
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    cMapUrl: '/pdfjs/cmaps/',
    wasmUrl: '/pdfjs/wasm/',
  });
}

type PageLink = { key: string; url?: string; dest?: unknown; style: React.CSSProperties };

/** The page's links as boxes over the drawing, placed in percentages so they follow its size. */
async function readLinks(page: PDFPageProxy): Promise<PageLink[]> {
  const viewport = page.getViewport({ scale: 1 });
  const annotations = await page.getAnnotations();
  return annotations.flatMap((annotation) => {
    const url: string | undefined = /^(https?|mailto):/i.test(annotation.url ?? '') ? annotation.url : undefined;
    if (annotation.subtype !== 'Link' || (!url && !annotation.dest)) return [];
    // PDF rectangles are measured from the bottom left, so both corners are converted.
    const [left, bottom, right, top] = annotation.rect as [number, number, number, number];
    const [x1, y1] = viewport.convertToViewportPoint(left, bottom) as [number, number];
    const [x2, y2] = viewport.convertToViewportPoint(right, top) as [number, number];
    const percent = (value: number, of: number) => `${(value / of) * 100}%`;
    return {
      key: annotation.id,
      url,
      dest: annotation.dest,
      style: {
        left: percent(Math.min(x1, x2), viewport.width),
        top: percent(Math.min(y1, y2), viewport.height),
        width: percent(Math.abs(x2 - x1), viewport.width),
        height: percent(Math.abs(y2 - y1), viewport.height),
      },
    };
  });
}

/** Scrolls to the page that a link inside the document points at. */
async function goTo(pdf: PDFDocumentProxy, dest: unknown) {
  const target = typeof dest === 'string' ? await pdf.getDestination(dest) : (dest as unknown[]);
  if (!target?.[0]) return;
  const index = await pdf.getPageIndex(target[0] as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
  document.querySelector(`[data-page="${index + 1}"]`)?.scrollIntoView({ behavior: 'smooth' });
}

/** One page, drawn only once it is close to the screen. Only the reader's pages are tracked and clickable. */
export function Sheet({ pdf, number, tracked }: { pdf: PDFDocumentProxy; number: number; tracked?: boolean }) {
  const [links, setLinks] = useState<PageLink[]>([]);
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
      if (tracked) void readLinks(page).then((found) => !cancelled && setLinks(found), () => {});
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
  }, [pdf, number, near, tracked]);

  return (
    <div ref={box} className="sheet" data-page={tracked ? number : undefined} style={{ aspectRatio: ratio }}>
      <canvas ref={canvas} role="img" aria-label={`Page ${number}`} />
      {links.map(({ key, url, dest, style }) =>
        url ? (
          <a key={key} style={style} href={url} title={url} aria-label={url} target="_blank" rel="noopener noreferrer" />
        ) : (
          <button key={key} style={style} aria-label="Go to linked page" onClick={() => void goTo(pdf, dest)} />
        ),
      )}
    </div>
  );
}
