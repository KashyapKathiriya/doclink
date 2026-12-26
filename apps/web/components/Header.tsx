'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';
import { Logo } from './Icons';

export function Header() {
  const router = useRouter();
  async function signOut() {
    await api.POST('/v1/auth/logout');
    router.push('/login');
  }
  return (
    <header className="bar">
      <NextLink href="/documents" className="brand">
        <Logo />
        Sentleaf
      </NextLink>
      <button className="plain" onClick={signOut}>
        Sign out
      </button>
    </header>
  );
}
