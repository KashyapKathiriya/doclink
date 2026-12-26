import NextLink from 'next/link';

export default function Home() {
  return (
    <main className="page">
      <header className="bar">
        <span className="brand">sentleaf</span>
        <NextLink href="/login" className="button plain">
          Sign in
        </NextLink>
      </header>
      <h1>Send a PDF as a link you can still control</h1>
      <p>
        Attach a proposal or résumé to an email and you never hear what happened to it. Upload it here instead and send
        the link.
      </p>
      <ul>
        <li>See when it was opened and how long each page was on screen.</li>
        <li>Add a passcode or an expiry date.</li>
        <li>Revoke the link and it stops working, including in tabs that are already open.</li>
      </ul>
      <p className="muted">
        Readers are told that opening is recorded. No IP addresses or tracking cookies are stored for them.
      </p>
    </main>
  );
}
