'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, unwrap } from '@/lib/api/client';

export function Header() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    unwrap(api.GET('/v1/auth/me')).then(
      (user) => setDemo(user.demo),
      () => {},
    );
  }, []);

  async function signOut() {
    try {
      await unwrap(api.POST('/v1/auth/logout'));
      router.push(demo ? '/' : '/login');
    } catch {
      setFailed(true);
    }
  }

  return (
    <header className="masthead">
      <div className="inner">
        <NextLink href="/documents" className="wordmark">
          Sentleaf
        </NextLink>
        <nav>
          <NextLink href="/documents">Documents</NextLink>
          <NextLink href="/account">Account</NextLink>
          <button className="text" onClick={signOut}>
            {demo ? 'Leave demo' : 'Sign out'}
          </button>
        </nav>
      </div>
      {demo && (
        <p className="demo-note">You are looking at a read-only demo with made-up data.</p>
      )}
      {failed && (
        <p className="error inner" role="alert">
          You are still signed in. Try signing out again.
        </p>
      )}
    </header>
  );
}
