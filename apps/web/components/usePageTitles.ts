'use client';

import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';

/** The page's heading: the first line set clearly larger than the body text, if there is one. */
async function headingOf(page: PDFPageProxy) {
  const { items } = await page.getTextContent();
  const text = items.flatMap((item) => ('str' in item && item.str.trim() ? [item] : []));
  if (!text.length) return null;
  const sizes = text.map((item) => item.height).sort((a, b) => a - b);
  const largest = sizes.at(-1)!;
  // The lower median, so that a page holding only a heading and a page number still has a heading.
  const body = sizes[Math.floor((sizes.length - 1) / 2)]!;
  if (text.length > 1 && largest < body * 1.2) return null;
  const first = text.find((item) => item.height >= largest * 0.95)!;
  const line = text
    .filter((item) => Math.abs(item.transform[5] - first.transform[5]) < largest / 2 && item.height >= largest * 0.95)
    .map((item) => item.str)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > 48 ? `${line.slice(0, 46).trimEnd()}…` : line;
}

export function usePageTitles(pdf: PDFDocumentProxy | undefined) {
  const [titles, setTitles] = useState<(string | null)[]>([]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    void Promise.all(
      Array.from({ length: pdf.numPages }, (_, index) => pdf.getPage(index + 1).then(headingOf)),
    ).then(
      (found) => !cancelled && setTitles(found),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [pdf]);

  return titles;
}
