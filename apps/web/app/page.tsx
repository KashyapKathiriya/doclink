import NextLink from 'next/link';
import { Logo } from '@/components/Icons';
import { PageBars } from '@/components/PageBars';

const steps = [
  ['Upload a PDF', 'A proposal, a résumé, a quote. Up to 15 MB.'],
  ['Send a link', 'One per person, with a passcode or an expiry date if you want them.'],
  ['See what was read', 'When it was opened and how long each page was on screen.'],
];

export default function Home() {
  return (
    <main className="page">
      <header className="bar">
        <span className="brand">
          <Logo />
          Sentleaf
        </span>
        <NextLink href="/login" className="button plain">
          Sign in
        </NextLink>
      </header>

      <section className="hero">
        <div>
          <h1>Know what happens after you press send</h1>
          <p className="lead">
            Share a PDF as a link you still control. See which pages were read, and revoke it whenever you like, even
            while someone has it open.
          </p>
          <NextLink href="/login" className="button big">
            Get started
          </NextLink>
          <p className="muted">
            Readers are told that opening is recorded. No IP addresses or tracking cookies are stored for them.
          </p>
        </div>
        <div className="showcase">
          <div className="paper" aria-hidden="true">
            <b />
            {Array.from({ length: 11 }, (_, line) => (
              <i key={line} />
            ))}
          </div>
          <figure className="card example">
          <figcaption className="row">
            <strong>Priya at Northwind</strong>
            <span className="tag plain-case">Example report</span>
          </figcaption>
          <p className="muted">Opened twice. Most time on page 3.</p>
          <PageBars seconds={[48, 71, 164, 22]} />
          </figure>
        </div>
      </section>

      <ol className="steps">
        {steps.map(([title, text], index) => (
          <li className="card" key={title}>
            <span className="num">{index + 1}</span>
            <h2>{title}</h2>
            <p className="muted">{text}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
