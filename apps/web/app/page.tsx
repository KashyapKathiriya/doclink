import type { Metadata } from 'next';
import NextLink from 'next/link';
import { MockPage } from '@/components/Paper';
import { TryDemo } from '@/components/TryDemo';
import { DESCRIPTION, SITE_URL, TITLE } from '@/lib/site';

export const metadata: Metadata = { title: TITLE, alternates: { canonical: '/' } };

const app = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Sentleaf',
  url: `${SITE_URL}/`,
  description: DESCRIPTION,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Any',
  featureList: ['Revocable PDF share links', 'Passcodes and expiry dates', 'Page-by-page reading times'],
};

const example = [
  { time: '22s', name: 'Cover', kind: 'cover' },
  { time: '1m 11s', name: 'Scope', kind: 'text' },
  { time: '48s', name: 'Timeline', kind: 'chart' },
  { time: '2m 44s', name: 'Cost', kind: 'table' },
] as const;

const steps = [
  ['Upload a PDF', 'A proposal, a résumé, a quote. Up to 15 MB.'],
  ['Send a link', 'One per person, with a passcode or an expiry date if you want them.'],
  ['See what was read', 'When it was opened and how long each page was on screen.'],
];

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(app) }} />
      <header className="masthead">
        <div className="inner">
          <span className="wordmark">Sentleaf</span>
          <nav>
            <NextLink href="/login">Sign in</NextLink>
          </nav>
        </div>
      </header>
      <main className="page">
        <section className="hero">
          <div>
            <h1>
              Know what happens after you <em>press send</em>.
            </h1>
            <p className="lead">
              Share a PDF as a link you still control. See which pages were read, and revoke it whenever you like, even
              while someone has it open.
            </p>
            <div className="actions">
              <NextLink href="/login?new=1" className="button">
                Get started
              </NextLink>
              <TryDemo />
            </div>
            <p className="muted small assurance">
              Readers are told that opening is recorded. No IP addresses or tracking cookies are kept in visit records.
            </p>
          </div>
          <figure className="example">
            <figcaption>
              <span className="small muted">An example report</span>
              Priya spent longest on <em>Cost</em>.
            </figcaption>
            <ol className="proofs">
              {example.map(({ time, name, kind }, index) => (
                <li key={name} className={name === 'Cost' ? 'top' : undefined}>
                  <div className="folio">{index + 1}</div>
                  <MockPage kind={kind} />
                  <div className="time">{time}</div>
                  <div className="name">{name}</div>
                </li>
              ))}
            </ol>
          </figure>
        </section>
        <ol className="steps">
          {steps.map(([title, text], index) => (
            <li key={title}>
              <span className="num">{index + 1}</span>
              <h2>{title}</h2>
              <p className="muted">{text}</p>
            </li>
          ))}
        </ol>
        <footer className="colophon small muted">
          <span>Sentleaf</span>
          <NextLink href="/privacy">What is recorded</NextLink>
        </footer>
      </main>
    </>
  );
}
