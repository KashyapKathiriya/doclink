'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Logo } from '@/components/Icons';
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

  const choose = (create: boolean) => () => {
    setCreating(create);
    setError('');
  };

  return (
    <main className="center">
      <NextLink href="/" className="brand">
        <Logo />
        Sentleaf
      </NextLink>
      <div className="card">
        <h1 className="sr-only">{creating ? 'Create an account' : 'Sign in'}</h1>
        <div className="tabs">
          <button type="button" aria-pressed={!creating} onClick={choose(false)}>
            Sign in
          </button>
          <button type="button" aria-pressed={creating} onClick={choose(true)}>
            I have an invite
          </button>
        </div>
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
              placeholder={creating ? 'At least 10 characters' : undefined}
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
          <button className="wide" disabled={busy}>
            {creating ? 'Create account' : 'Continue'}
          </button>
        </form>
      </div>
    </main>
  );
}
