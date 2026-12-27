import NextLink from 'next/link';
import { Envelope } from '@/components/Paper';

export default function NotFound() {
  return (
    <main className="letter">
      <title>Page not found · Sentleaf</title>
      <span className="wordmark">Sentleaf</span>
      <Envelope closed />
      <h1>There is nothing at this address.</h1>
      <p>
        <NextLink href="/">Go to the front page</NextLink>
      </p>
    </main>
  );
}
