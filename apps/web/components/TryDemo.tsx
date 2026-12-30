'use client';

import { useRouter } from 'next/navigation';
import { api, unwrap } from '@/lib/api/client';
import { useAction } from './useAction';

export function TryDemo() {
  const router = useRouter();
  const { run, busy, error } = useAction();

  const start = () =>
    run(async () => {
      await unwrap(api.POST('/v1/auth/demo'));
      router.push('/documents');
    });

  return (
    <>
      <button className="line" disabled={busy} onClick={() => void start()}>
        {busy ? 'Opening the demo' : 'Try the live demo'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
