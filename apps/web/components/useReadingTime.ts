'use client';

import { useEffect } from 'react';

const REPORT_EVERY = 10; // seconds
const IDLE_AFTER = 180_000; // ms without input before the clock stops

/**
 * The page that fills most of the window. When several small pages fit at once, the one
 * nearest the reader's place in the scroll wins, so the last page of a deck is counted.
 */
export function mainPage() {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  const focus = window.innerHeight * (scrollable > 0 ? window.scrollY / scrollable : 0);
  let best: { page: number; height: number; distance: number } | undefined;
  for (const sheet of document.querySelectorAll<HTMLElement>('[data-page]')) {
    const box = sheet.getBoundingClientRect();
    const height = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
    if (height <= 0) continue;
    const distance = Math.abs((box.top + box.bottom) / 2 - focus);
    const better = !best || height > best.height + 1 || (height > best.height - 1 && distance < best.distance);
    if (better) best = { page: Number(sheet.dataset.page), height, distance };
  }
  return best?.page;
}

export type Ending = 'closed' | 'expired';

/**
 * Counts one second a second for the page that fills most of the window, while the
 * tab is visible, and reports running totals. Each report also tells us whether the
 * link is still open.
 */
export function useReadingTime(token: string, viewKey: string, onEnd: (ending: Ending) => void) {
  useEffect(() => {
    // Kept with the visit's key, so that totals carry on after a reload instead of restarting.
    const store = `seconds:${viewKey}`;
    const seconds = new Map<number, number>(JSON.parse(sessionStorage.getItem(store) ?? '[]'));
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
      if (response?.status === 401) onEnd('expired');
      else if (response && [404, 410].includes(response.status)) onEnd('closed');
    }

    const timer = setInterval(() => {
      ticks += 1;
      const visible = document.visibilityState === 'visible';
      if (visible && Date.now() - lastInput < IDLE_AFTER) {
        const page = mainPage();
        if (page) {
          seconds.set(page, (seconds.get(page) ?? 0) + 1);
          sessionStorage.setItem(store, JSON.stringify([...seconds]));
        }
      }
      // Report early once so a quick glance is not lost. A visible page keeps checking
      // that the link is open, so revoking clears the screen.
      if (visible && (ticks === 2 || ticks % REPORT_EVERY === 0)) void report();
    }, 1000);

    const changed = () => {
      if (document.visibilityState === 'visible') active();
      void report();
    };

    const inputs = ['scroll', 'pointermove', 'pointerdown', 'keydown'] as const;
    inputs.forEach((name) => window.addEventListener(name, active, { passive: true }));
    document.addEventListener('visibilitychange', changed);
    return () => {
      clearInterval(timer);
      inputs.forEach((name) => window.removeEventListener(name, active));
      document.removeEventListener('visibilitychange', changed);
    };
  }, [token, viewKey, onEnd]);
}
