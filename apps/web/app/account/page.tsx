'use client';

import { useState, type FormEvent } from 'react';
import { Confirm } from '@/components/Confirm';
import { Header } from '@/components/Header';
import { useAction } from '@/components/useAction';
import { useLoad } from '@/components/useLoad';
import { api, unwrap } from '@/lib/api/client';

const load = () => unwrap(api.GET('/v1/auth/me'));

export default function Account() {
  const { data, error } = useLoad(load);
  const [saved, setSaved] = useState<'name' | 'password'>();
  const [deleting, setDeleting] = useState('');
  const naming = useAction();
  const password = useAction();
  const removal = useAction();
  const [confirming, setConfirming] = useState(false);

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name'));
    setSaved(undefined);
    if (await naming.run(() => unwrap(api.PATCH('/v1/auth/me', { body: { name } })))) setSaved('name');
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const body = { current: String(form.get('current')), next: String(form.get('next')) };
    setSaved(undefined);
    if (await password.run(() => unwrap(api.POST('/v1/auth/password', { body })))) {
      element.reset();
      setSaved('password');
    }
  }

  const remove = () =>
    removal.run(async () => {
      await unwrap(api.POST('/v1/auth/delete', { body: { password: deleting } }));
      window.location.assign('/');
    });

  return (
    <>
      <title>Account · Sentleaf</title>
      <Header />
      <main className="page account">
        <h1>Your account</h1>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {data && (
          <>
            <p className="byline">{data.email}</p>
            <section>
              <h2>Your name</h2>
              <p className="muted small">Readers see it with your email address.</p>
              <form onSubmit={rename}>
                <label>
                  Name
                  <input name="name" defaultValue={data.name} maxLength={60} autoComplete="name" required />
                </label>
                {naming.error && (
                  <p className="error" role="alert">
                    {naming.error}
                  </p>
                )}
                <button disabled={naming.busy}>Save name</button>
                <p className="small muted" role="status">
                  {saved === 'name' && 'Saved.'}
                </p>
              </form>
            </section>
            <section>
              <h2>Password</h2>
              <p className="muted small">Changing it signs you out everywhere else.</p>
              <form onSubmit={changePassword}>
                <label>
                  Current password
                  <input name="current" type="password" autoComplete="current-password" required />
                </label>
                <label>
                  New password
                  <input name="next" type="password" autoComplete="new-password" minLength={10} maxLength={200} required />
                </label>
                {password.error && (
                  <p className="error" role="alert">
                    {password.error}
                  </p>
                )}
                <button disabled={password.busy}>Change password</button>
                <p className="small muted" role="status">
                  {saved === 'password' && 'Your password was changed.'}
                </p>
              </form>
            </section>
            <section>
              <h2>Delete account</h2>
              <p className="muted small">Removes your documents, their links and every visit record.</p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setConfirming(true);
                }}
              >
                <label>
                  Your password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={deleting}
                    onChange={(event) => setDeleting(event.target.value)}
                    required
                  />
                </label>
                <button className="line">Delete my account</button>
                {confirming && (
                  <Confirm
                    question="Delete your account?"
                    detail="Every link you have sent stops working. This cannot be undone."
                    action="Yes, delete it"
                    onConfirm={() => void remove()}
                    onCancel={() => setConfirming(false)}
                  />
                )}
                {removal.error && (
                  <p className="error" role="alert">
                    {removal.error}
                  </p>
                )}
              </form>
            </section>
          </>
        )}
      </main>
    </>
  );
}
