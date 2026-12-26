'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EyeIcon, FileIcon, Logo } from '@/components/Icons';
import { Reader } from '@/components/Reader';
import { api, unwrap } from '@/lib/api/client';

type Peek = { name: string; sender: string; needsPasscode: boolean };
type Opened = { viewKey: string; name: string; allowDownload: boolean; recorded: boolean };

export default function ViewerPage() {
  const { token } = useParams<{ token: string }>();
  const [peek, setPeek] = useState<Peek>();
  const [opened, setOpened] = useState<Opened>();
  const [closed, setClosed] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    unwrap(api.GET('/v1/view/{token}', { params: { path: { token } } })).then(setPeek, (cause: Error) =>
      setClosed(cause.message),
    );
  }, [token]);

  // Removes the document from the screen as soon as the server says access has ended.
  const onClosed = useCallback(() => {
    setOpened(undefined);
    setClosed('This link is no longer available.');
  }, []);

  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const passcode = String(new FormData(event.currentTarget).get('passcode') ?? '');
    setBusy(true);
    setError('');
    try {
      setOpened(await unwrap(api.POST('/v1/view/{token}/open', { params: { path: { token } }, body: { passcode } })));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (opened) {
    return (
      <main>
        <Reader token={token} onClosed={onClosed} {...opened} />
        <Footer token={token} />
      </main>
    );
  }

  return (
    <main className="shared">
      <span className="brand">
        <Logo />
        Sentleaf
      </span>
      {closed ? (
        <div className="card">
          <h1>{closed}</h1>
          <p className="muted">Ask the person who sent it for a new link.</p>
        </div>
      ) : !peek ? (
        <p className="card muted">Loading</p>
      ) : (
        <>
          <div className="card">
            <span className="tile">
              <FileIcon size={26} />
            </span>
            <h1>{peek.name}</h1>
            <p className="muted">Shared by {peek.sender}</p>
            <form onSubmit={open}>
              {peek.needsPasscode && (
                <label>
                  Passcode
                  <input name="passcode" type="password" autoComplete="off" required />
                </label>
              )}
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <p className="disclosure">
                <EyeIcon size={18} />
                <span>
                  If you open this, the sender can see when you did, how long you spent on each page, and whether you
                  used a phone or a computer.
                </span>
              </p>
              <button className="wide" disabled={busy}>
                Open document
              </button>
            </form>
          </div>
          <Footer token={token} />
        </>
      )}
    </main>
  );
}

function Footer({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'writing' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    try {
      await unwrap(api.POST('/v1/view/{token}/report', { params: { path: { token } }, body: { reason } }));
      setState('sent');
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <footer className="notice">
      {state === 'idle' && (
        <button className="quiet" onClick={() => setState('writing')}>
          Report this document
        </button>
      )}
      {state === 'writing' && (
        <form onSubmit={send}>
          <label>
            What is wrong with it?
            <textarea name="reason" rows={3} minLength={5} maxLength={1000} required />
          </label>
          {error && <p className="error">{error}</p>}
          <button>Send report</button>
        </form>
      )}
      {state === 'sent' && <p className="muted">Thank you. The report was recorded.</p>}
    </footer>
  );
}
