'use client';

import { Envelope } from '@/components/Paper';

export default function Failure({ reset }: { reset: () => void }) {
  return (
    <main className="letter">
      <title>Something went wrong · Sentleaf</title>
      <span className="wordmark">Sentleaf</span>
      <Envelope closed />
      <h1>Something went wrong.</h1>
      <div className="stack center">
        <button onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
