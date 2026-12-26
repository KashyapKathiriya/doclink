'use client';

import { useEffect } from 'react';

const REPORT_EVERY = 10; // seconds
const IDLE_AFTER = 180_000; // ms without input before the clock stops

/** The page that fills most of the window. */
export function mainPage() {
  let best: { page: number; height: number } | undefined;
  for (const sheet of document.querySelectorAll<HTMLElement>('[data-page]')) {
    const box = sheet.getBoundingClientRect();
    const height = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
    if (height > 0 && (!best || height > best.height)) best = { page: Number(sheet.dataset.page), height };
  }
  return best?.page;
}

/**
 * Counts one second a second for the page that fills most of the window, while the
 * tab is visible, and reports running totals. Each report also tells us whether the
 * link is still open.
 */
export function useReadingTime(token: string, viewKey: string, onClosed: () => void) {
  useEffect(() => {
    const seconds = new Map<number, number>();
    let lastInput = Date.now();
    let ticks = 0;

    const active = () => {
      lastInput = Date.now();
    };

    async function report() {
      const response = await fetch(`/api/v1/view/${token}/progress`, {
        method: 'POST',
        keepalive: true,
        headers: { 'content-type': 'application/json', 'x-view-key': viewKey },
        body: JSON.stringify({ pages: [...seconds].map(([page, total]) => ({ page, seconds: total })) }),
      }).catch(() => undefined);
      if (response && [401, 404, 410].includes(response.status)) onClosed();
    }

    const timer = setInterval(() => {
      ticks += 1;
      if (document.visibilityState === 'visible' && Date.now() - lastInput < IDLE_AFTER) {
        const page = mainPage();
        if (page) seconds.set(page, (seconds.get(page) ?? 0) + 1);
      }
      // Report early once so a quick glance is not lost.
      if (ticks === 2 || ticks % REPORT_EVERY === 0) void report();
    }, 1000);

    const hidden = () => {
      if (document.visibilityState === 'hidden') void report();
      else {
        active();
        void report();
      }
    };

    const inputs = ['scroll', 'pointermove', 'pointerdown', 'keydown'] as const;
    inputs.forEach((name) => window.addEventListener(name, active, { passive: true }));
    document.addEventListener('visibilitychange', hidden);
    return () => {
      clearInterval(timer);
      inputs.forEach((name) => window.removeEventListener(name, active));
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [token, viewKey, onClosed]);
}
