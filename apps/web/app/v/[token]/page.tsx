'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Envelope } from '@/components/Paper';
import { Reader } from '@/components/Reader';
import type { Ending } from '@/components/useReadingTime';
import { api, RequestError, unwrap } from '@/lib/api/client';
import { displayName, plural } from '@/lib/format';

type Peek = { name: string; sender: string; senderName: string; pageCount: number | null; needsPasscode: boolean };
type Opened = {
  viewKey: string;
  name: string;
  allowDownload: boolean;
  recorded: boolean;
  sender: string;
  senderName: string;
};
type State = 'loading' | 'ready' | 'closed' | 'unknown' | 'offline';

// Kept for this tab only, so a reload carries on the same visit.
const remember = {
  get: (token: string) => sessionStorage.getItem(`view:${token}`) ?? undefined,
  set: (token: string, key: string) => sessionStorage.setItem(`view:${token}`, key),
  clear: (token: string) => sessionStorage.removeItem(`view:${token}`),
};

export default function ViewerPage() {
  const { token } = useParams<{ token: string }>();
  const [peek, setPeek] = useState<Peek>();
  const [state, setState] = useState<State>('loading');
  const [opened, setOpened] = useState<Opened>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const passcode = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const fail = useCallback((cause: unknown) => {
    const status = cause instanceof RequestError ? cause.status : 0;
    setState(status === 410 ? 'closed' : status === 404 || status === 400 ? 'unknown' : 'offline');
  }, []);

  const post = useCallback(
    async (body: { passcode?: string; resume?: string }) => {
      const result = await unwrap(
        api.POST('/v1/view/{token}/open', { params: { path: { token } }, body }),
      );
      remember.set(token, result.viewKey);
      setOpened(result);
    },
    [token],
  );

  const start = useCallback(async () => {
    setState('loading');
    try {
      const found = await unwrap(api.GET('/v1/view/{token}', { params: { path: { token } } }));
      setPeek(found);
      const resume = remember.get(token);
      if (resume) {
        try {
          await post({ resume });
        } catch (cause) {
          // Only a session that has ended is forgotten. After any other failure, "Try again" resumes it.
          if (!(cause instanceof RequestError) || cause.status !== 401) throw cause;
          remember.clear(token);
        }
      }
      setState('ready');
    } catch (cause) {
      fail(cause);
    }
  }, [token, post, fail]);

  useEffect(() => {
    void start();
  }, [start]);

  // Removes the document from the screen as soon as the link is closed.
  const onEnd = useCallback(
    (ending: Ending) => {
      remember.clear(token);
      setOpened(undefined);
      if (ending === 'closed') setState('closed');
      else setError('Your reading session ended. Open the document again to carry on.');
    },
    [token],
  );

  useEffect(() => {
    if (state === 'closed' || state === 'unknown') heading.current?.focus();
  }, [state]);

  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post({ passcode: passcode.current?.value });
    } catch (cause) {
      const status = (cause as RequestError).status;
      if (status === 410 || status === 404) fail(cause);
      else {
        setError(
          status === 403
            ? `That passcode is not right. Check the message from ${peek?.senderName || 'the sender'}.`
            : (cause as Error).message,
        );
        passcode.current?.select();
      }
    } finally {
      setBusy(false);
    }
  }

  if (opened) {
    return (
      <main>
        <Reader token={token} onEnd={onEnd} {...opened} />
        <Footer token={token} />
      </main>
    );
  }

  const from = peek?.senderName || peek?.sender;
  return (
    <main className="letter">
      <title>{state === 'ready' ? `${from} sent you a document` : 'Sentleaf'}</title>
      <span className="wordmark">Sentleaf</span>
      <Envelope closed={state === 'closed' || state === 'unknown'} small={peek?.needsPasscode} />
      {state === 'loading' && (
        <p className="muted" role="status">
          Loading
        </p>
      )}
      {state === 'closed' && (
        <>
          <h1 ref={heading} tabIndex={-1}>
            This link is no longer available.
          </h1>
          <p className="muted">Ask the person who sent it for a new link.</p>
        </>
      )}
      {state === 'unknown' && (
        <>
          <h1 ref={heading} tabIndex={-1}>
            This link does not work.
          </h1>
          <p className="muted">Check that you copied all of it, or ask the sender for it again.</p>
        </>
      )}
      {state === 'offline' && (
        <>
          <h1>We could not load this.</h1>
          <p className="muted">The link may be fine. Check your connection and try again.</p>
          <div className="stack center">
            <button onClick={() => void start()}>Try again</button>
          </div>
        </>
      )}
      {state === 'ready' && peek && (
        <>
          <h1>{from} sent you a document</h1>
          <div className="about">
            <p className="filename">{peek.needsPasscode ? 'Enter the passcode to see what it is.' : displayName(peek.name)}</p>
            {peek.pageCount !== null && <p>{plural(peek.pageCount, 'page')}</p>}
            {/* The name is chosen by the sender, so the address is shown as well. */}
            {peek.senderName && <p className="small">{peek.sender}</p>}
          </div>
          <form onSubmit={open}>
            {peek.needsPasscode && (
              <div className="field">
                <label htmlFor="passcode">Passcode</label>
                <span className="reveal">
                  <input
                    id="passcode"
                    ref={passcode}
                    type={show ? 'text' : 'password'}
                    autoComplete="off"
                    autoCapitalize="none"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'open-error' : undefined}
                    required
                  />
                  <button type="button" className="text" onClick={() => setShow(!show)} aria-pressed={show}>
                    Show
                  </button>
                </span>
              </div>
            )}
            {error && (
              <p className="error" role="alert" id="open-error">
                {error}
              </p>
            )}
            <p className="promise">
              If you open this, {peek.senderName || 'the sender'} can see when you did, how long each page was on screen,
              and whether you used a phone or a computer.
            </p>
            <button className="wide" disabled={busy}>
              {busy ? 'Opening' : 'Open document'}
            </button>
          </form>
          <Footer token={token} />
        </>
      )}
    </main>
  );
}

function Footer({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'writing' | 'sent'>('idle');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    setBusy(true);
    try {
      await unwrap(api.POST('/v1/view/{token}/report', { params: { path: { token } }, body: { reason } }));
      setState('sent');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <footer className="notice">
      {state === 'idle' && (
        <button className="text" onClick={() => setState('writing')}>
          Report this document
        </button>
      )}
      {state === 'writing' && (
        <form onSubmit={send}>
          <label>
            What is wrong with it?
            <textarea name="reason" rows={3} minLength={5} maxLength={1000} required autoFocus />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button disabled={busy}>Send report</button>
        </form>
      )}
      <p className="muted small" role="status">
        {state === 'sent' && 'Thank you. The report was recorded.'}
      </p>
    </footer>
  );
}
