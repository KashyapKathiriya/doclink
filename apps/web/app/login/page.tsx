'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAction } from '@/components/useAction';
import { api, RequestError, unwrap } from '@/lib/api/client';

/** Only paths on this site, so a link cannot send someone elsewhere after signing in. */
function destination() {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && /^\/(?![/\\])/.test(next) ? next : '/documents';
}

export default function Login() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [show, setShow] = useState(false);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const action = useAction();

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('new')) setCreating(true);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name));
    const credentials = { email: field('email'), password: field('password') };
    setBusy(true);
    setFailure('');
    // Not `useAction`'s error handling: here a 401 means a wrong password, not a lapsed session.
    await action.run(async () => {
      try {
        if (creating) {
          const body = { ...credentials, name: field('name'), inviteCode: field('inviteCode') };
          await unwrap(api.POST('/v1/auth/signup', { body }));
        } else {
          await unwrap(api.POST('/v1/auth/login', { body: credentials }));
        }
        router.push(destination());
      } catch (cause) {
        setFailure(cause instanceof RequestError ? cause.message : 'Something went wrong.');
        setBusy(false);
      }
    });
  }

  return (
    <main className="narrow">
      <title>{creating ? 'Create your account · Sentleaf' : 'Sign in · Sentleaf'}</title>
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
        <div className="field">
          <label htmlFor="password">Password</label>
          <span className="reveal">
            <input
              id="password"
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete={creating ? 'new-password' : 'current-password'}
              minLength={creating ? 10 : undefined}
              placeholder={creating ? 'At least 10 characters' : undefined}
              required
            />
            <button type="button" className="text" aria-pressed={show} onClick={() => setShow(!show)}>
              Show
            </button>
          </span>
        </div>
        {creating && (
          <label>
            Invite code
            <input name="inviteCode" autoCapitalize="none" required />
          </label>
        )}
        {failure && (
          <p className="error" role="alert">
            {failure}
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
            setFailure('');
          }}
        >
          {creating ? 'I already have an account' : 'I have an invite'}
        </button>
      </p>
    </main>
  );
}
