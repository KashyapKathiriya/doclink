'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { openPdf } from './pdf';

/** The signed-in owner's document, for thumbnails. Stays undefined if it cannot be drawn. */
export function useOwnPdf(documentId: string) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    (async () => {
      const response = await fetch(`/api/v1/documents/${documentId}/file`);
      if (!response.ok) return;
      const task = await openPdf(await response.arrayBuffer());
      destroy = () => task.destroy();
      const loaded = await task.promise;
      if (!cancelled) setPdf(loaded);
    })().catch(() => {});
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [documentId]);

  return pdf;
}
