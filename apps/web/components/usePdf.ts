'use client';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { openPdf } from './pdf';

/** The signed-in owner's document, for thumbnails. `failed` if it cannot be drawn. */
export function useOwnPdf(documentId: string) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    (async () => {
      const response = await fetch(`/api/v1/documents/${documentId}/file`);
      if (!response.ok) throw new Error();
      const task = await openPdf(await response.arrayBuffer());
      if (cancelled) return void task.destroy();
      destroy = () => task.destroy();
      const loaded = await task.promise;
      if (!cancelled) setPdf(loaded);
    })().catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [documentId]);

  return { pdf, failed };
}
