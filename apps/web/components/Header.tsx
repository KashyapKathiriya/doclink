'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';

export function Header() {
  const router = useRouter();
  async function signOut() {
    await api.POST('/v1/auth/logout');
    router.push('/login');
  }
  return (
    <header className="masthead">
      <NextLink href="/documents" className="wordmark">
        Sentleaf
      </NextLink>
      <nav>
        <NextLink href="/documents">All documents</NextLink>
        <button className="text" onClick={signOut}>
          Sign out
        </button>
      </nav>
    </header>
  );
}
