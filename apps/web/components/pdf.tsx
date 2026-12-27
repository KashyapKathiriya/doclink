'use client';

import type { PDFDocumentProxy, PDFPageProxy, RenderTask, TextLayer } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';

const load = () => import('pdfjs-dist/legacy/build/pdf.mjs');

export async function openPdf(bytes: ArrayBuffer) {
  const pdfjs = await load();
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

export function scrollToPage(number: number) {
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector(`[data-page="${number}"]`)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
}

/** Scrolls to the page that a link inside the document points at. */
async function goTo(pdf: PDFDocumentProxy, dest: unknown) {
  const target = typeof dest === 'string' ? await pdf.getDestination(dest) : (dest as unknown[]);
  const first = target?.[0];
  if (first === undefined || first === null) return;
  // A destination names its page by reference or by number.
  const index =
    typeof first === 'number' ? first : await pdf.getPageIndex(first as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
  scrollToPage(index + 1);
}

/**
 * One page. It is drawn only while near the screen and released afterwards, so a long
 * document does not exhaust a phone's memory. In the reader, the page's text lies over
 * the drawing, so it can be selected, searched and read aloud.
 */
export function Sheet({ pdf, number, reading }: { pdf: PDFDocumentProxy; number: number; reading?: boolean }) {
  const [links, setLinks] = useState<PageLink[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [shape, setShape] = useState({ width: 0, height: 0 });
  const [near, setNear] = useState(false);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = box.current!;
    const visibility = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), { rootMargin: '1200px' });
    // Redraws after a rotation or zoom, so text stays sharp.
    let timer: ReturnType<typeof setTimeout>;
    const size = new ResizeObserver(([entry]) => {
      clearTimeout(timer);
      timer = setTimeout(() => setWidth(Math.round(entry!.contentRect.width)), 120);
    });
    visibility.observe(element);
    size.observe(element);
    return () => {
      clearTimeout(timer);
      visibility.disconnect();
      size.disconnect();
    };
  }, []);

  // Shape, links and text are read once, so off-screen pages can still be searched and read aloud.
  useEffect(() => {
    let cancelled = false;
    let text: TextLayer | undefined;
    const container = layer.current;
    void (async () => {
      const page = await pdf.getPage(number);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setShape({ width: base.width, height: base.height });
      if (!reading) return;
      setLinks(await readLinks(page));
      const [pdfjs, content] = await Promise.all([load(), page.getTextContent()]);
      if (cancelled || !container) return;
      container.replaceChildren();
      text = new pdfjs.TextLayer({ textContentSource: content, container, viewport: base });
      await text.render();
      if (!cancelled && !container.textContent?.trim()) {
        container.textContent = `Page ${number} has no text to read. It is probably a scanned image.`;
        container.classList.add('sr-only');
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
      text?.cancel();
    };
  }, [pdf, number, reading]);

  useEffect(() => {
    const target = canvas.current!;
    if (!near || !width) return;
    let task: RenderTask | undefined;
    let cancelled = false;
    void pdf.getPage(number).then((page) => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const scale = (width * Math.min(window.devicePixelRatio, 2)) / base.width;
      const viewport = page.getViewport({ scale });
      target.width = viewport.width;
      target.height = viewport.height;
      task = page.render({ canvas: target, viewport });
      task.promise.then(
        () => setFailed(false),
        (error: Error) => error.name !== 'RenderingCancelledException' && setFailed(true),
      );
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, number, near, width]);

  // Gives the bitmap's memory back once the page is far away.
  useEffect(() => {
    if (!near && canvas.current) canvas.current.width = canvas.current.height = 0;
  }, [near]);

  return (
    <div
      ref={box}
      className="sheet"
      data-page={reading ? number : undefined}
      style={
        {
          aspectRatio: shape.height ? shape.width / shape.height : 1 / Math.SQRT2,
          '--total-scale-factor': width && shape.width ? width / shape.width : 1,
        } as React.CSSProperties
      }
    >
      <canvas ref={canvas} role={reading ? undefined : 'img'} aria-label={`Page ${number}`} aria-hidden={reading} />
      {reading && <div ref={layer} className="textLayer" />}
      {failed && <p className="unreadable">This page could not be drawn.</p>}
      {links.map(({ key, url, dest, style }) =>
        url ? (
          <a key={key} className="hit" style={style} href={url} title={url} aria-label={url} target="_blank" rel="noopener noreferrer" />
        ) : (
          <button key={key} className="hit" style={style} aria-label="Go to linked page" onClick={() => void goTo(pdf, dest).catch(() => {})} />
        ),
      )}
    </div>
  );
}
