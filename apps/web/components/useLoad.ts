'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { RequestError } from '@/lib/api/client';

/** Loads data for a signed-in page and sends signed-out visitors to the login form. */
export function useLoad<T>(load: () => Promise<T>) {
  const router = useRouter();
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError('');
    } catch (cause) {
      if (cause instanceof RequestError && cause.status === 401) router.replace('/login');
      else setError((cause as Error).message);
    }
  }, [load, router]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
}
