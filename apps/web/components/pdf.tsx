'use client';

import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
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

/** One page, drawn only once it is close to the screen. */
export function Sheet({ pdf, number, tracked }: { pdf: PDFDocumentProxy; number: number; tracked?: boolean }) {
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
    <div ref={box} className="sheet" data-page={tracked ? number : undefined} style={{ aspectRatio: ratio }}>
      <canvas ref={canvas} role="img" aria-label={`Page ${number}`} />
    </div>
  );
}
