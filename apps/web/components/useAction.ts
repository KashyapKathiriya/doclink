'use client';

import { useCallback, useRef, useState } from 'react';
import { RequestError, signInAgain } from '@/lib/api/client';

/** Runs one change at a time, so a double click cannot do it twice, and keeps its error. */
export function useAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = useCallback(async (action: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (cause) {
      if (cause instanceof RequestError && cause.status === 401) signInAgain();
      else setError((cause as Error).message);
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  return { run, busy, error };
}
