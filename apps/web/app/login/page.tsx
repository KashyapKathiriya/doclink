'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, unwrap } from '@/lib/api/client';

export default function Login() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name));
    const credentials = { email: field('email'), password: field('password') };
    setBusy(true);
    setError('');
    try {
      if (creating) {
        const body = { ...credentials, name: field('name'), inviteCode: field('inviteCode') };
        await unwrap(api.POST('/v1/auth/signup', { body }));
      } else {
        await unwrap(api.POST('/v1/auth/login', { body: credentials }));
      }
      router.push('/documents');
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="narrow">
      <NextLink href="/" className="wordmark">
        Sentleaf
      </NextLink>
      <h1>{creating ? 'Create your account' : 'Welcome back'}</h1>
      <form onSubmit={submit}>
        {creating && (
          <label>
            Your name, as readers will see it
            <input name="name" autoComplete="name" maxLength={60} required />
          </label>
        )}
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
          {creating ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p className="switch">
        <button
          className="text"
          onClick={() => {
            setCreating(!creating);
            setError('');
          }}
        >
          {creating ? 'I already have an account' : 'I have an invite'}
        </button>
      </p>
    </main>
  );
}
