'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Header } from '@/components/Header';
import { api, unwrap } from '@/lib/api/client';

export default function Login() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email'));
    const password = String(form.get('password'));
    setBusy(true);
    setError('');
    try {
      if (creating) {
        const inviteCode = String(form.get('inviteCode'));
        await unwrap(api.POST('/v1/auth/signup', { body: { email, password, inviteCode } }));
      } else {
        await unwrap(api.POST('/v1/auth/login', { body: { email, password } }));
      }
      router.push('/documents');
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <Header signedIn={false} />
      <div className="narrow">
        <h1>{creating ? 'Create an account' : 'Sign in'}</h1>
        <form onSubmit={submit}>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={creating ? 'new-password' : 'current-password'}
              minLength={creating ? 10 : undefined}
              required
            />
          </label>
          {creating && (
            <label>
              Invite code
              <input name="inviteCode" required />
            </label>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button disabled={busy}>{creating ? 'Create account' : 'Sign in'}</button>
        </form>
        <p>
          <button
            className="plain"
            onClick={() => {
              setCreating(!creating);
              setError('');
            }}
          >
            {creating ? 'I already have an account' : 'I have an invite code'}
          </button>
        </p>
      </div>
    </main>
  );
}
