'use client';

import { useCallback, useEffect, useState } from 'react';
import { RequestError, signInAgain } from '@/lib/api/client';

/** Loads data for a signed-in page and sends signed-out visitors to the login form. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError('');
    } catch (cause) {
      if (cause instanceof RequestError && cause.status === 401) signInAgain();
      else setError((cause as Error).message);
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
}
