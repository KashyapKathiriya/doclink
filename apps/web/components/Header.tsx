'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';

export function Header({ signedIn = true }: { signedIn?: boolean }) {
  const router = useRouter();
  async function signOut() {
    await api.POST('/v1/auth/logout');
    router.push('/login');
  }
  return (
    <header className="bar">
      <NextLink href={signedIn ? '/documents' : '/'} className="brand">
        sentleaf
      </NextLink>
      {signedIn && (
        <button className="plain" onClick={signOut}>
          Sign out
        </button>
      )}
    </header>
  );
}
