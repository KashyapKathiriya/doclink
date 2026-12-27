'use client';

import { useState, type FormEvent } from 'react';
import { api, unwrap, type Link } from '@/lib/api/client';
import { useAction } from './useAction';

export const expiryFromDays = (days: number) => (days ? new Date(Date.now() + days * 86_400_000).toISOString() : null);

export function ExpiryOptions() {
  return (
    <>
      <option value="1">In 1 day</option>
      <option value="7">In 7 days</option>
      <option value="30">In 30 days</option>
      <option value="0">Never</option>
    </>
  );
}

/** Changes are sent only on Save, so that moving through a menu cannot alter a live link. */
export function LinkSettings({ link, onChange }: { link: Link; onChange: () => Promise<void> }) {
  const { run, busy, error } = useAction();
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const days = String(form.get('days'));
    const passcode = String(form.get('passcode'));
    setSaved(false);
    const done = await run(async () => {
      await unwrap(
        api.PATCH('/v1/links/{id}', {
          params: { path: { id: link.id } },
          body: {
            label: String(form.get('label')),
            allowDownload: form.get('allowDownload') === 'on',
            ...(days !== 'keep' && { expiresAt: expiryFromDays(Number(days)) }),
            ...(form.get('removePasscode') === 'on' ? { passcode: null } : passcode ? { passcode } : {}),
          },
        }),
      );
      await onChange();
    });
    if (done) {
      element.reset();
      setSaved(true);
    }
  }

  return (
    <details className="settings">
      <summary>Edit this link</summary>
      <form onSubmit={save} onChange={() => setSaved(false)}>
        <label>
          Name
          <input name="label" defaultValue={link.label} maxLength={100} required />
        </label>
        <label>
          Expires
          <select name="days" defaultValue="keep">
            <option value="keep">Leave as it is</option>
            <ExpiryOptions />
          </select>
        </label>
        <label>
          {link.hasPasscode ? 'New passcode' : 'Add a passcode'}
          <input name="passcode" minLength={4} maxLength={100} autoComplete="off" />
        </label>
        {link.hasPasscode && (
          <label className="check">
            <input name="removePasscode" type="checkbox" /> Remove the passcode
          </label>
        )}
        <label className="check">
          <input name="allowDownload" type="checkbox" defaultChecked={link.allowDownload} /> Show a download button
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="line" disabled={busy}>
          Save changes
        </button>
        <p className="small muted" role="status">
          {saved && 'Saved.'}
        </p>
      </form>
    </details>
  );
}
