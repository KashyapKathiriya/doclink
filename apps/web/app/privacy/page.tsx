import type { Metadata } from 'next';
import NextLink from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy · Sentleaf',
  description: 'What Sentleaf records when you open a shared document or keep an account, and what it never stores.',
  alternates: { canonical: '/privacy' },
};

export default function Privacy() {
  return (
    <main className="page prose">
      <NextLink href="/" className="wordmark">
        Sentleaf
      </NextLink>
      <h1>What is recorded</h1>
      <h2>If you open a link someone sent you</h2>
      <p>
        The sender can see when you opened it, when you were last reading, how long each page was on screen, and whether
        you used a phone or a computer. You are told this before the document opens, and nothing is recorded unless you
        open it.
      </p>
      <p>
        No name, IP address, browser details or cookie is kept in those records. Your browser holds a key for the visit
        until you close the tab, so that reloading the page does not count twice. To stop abuse, attempts are counted
        against your network address for up to an hour.
      </p>
      <h2>The demo</h2>
      <p>The demo is one shared account with made-up data. It cannot be changed, and opening its links records no visit in its report.</p>
      <h2>If you have an account</h2>
      <p>
        We keep your name, email address, a hash of your password, your files, your links and their visit records. One
        cookie keeps you signed in. Deleting your account from the account page removes all of it.
      </p>
      <h2>Reporting a document</h2>
      <p>Every shared document has a report button under it. Reports are read by the person who runs this site.</p>
    </main>
  );
}
