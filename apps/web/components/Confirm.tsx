'use client';

import { useEffect, useRef } from 'react';

type Props = { question: string; detail?: string; action: string; onConfirm: () => void; onCancel: () => void };

/** An inline second step for actions that cannot be undone. Focus starts on the safe choice. */
export function Confirm({ question, detail, action, onConfirm, onCancel }: Props) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <div
      className="confirm"
      role="alertdialog"
      aria-label={question}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
    >
      <strong>{question}</strong>
      {detail && <p className="small muted">{detail}</p>}
      <span className="actions">
        <button type="button" className="danger" onClick={onConfirm}>
          {action}
        </button>
        <button type="button" ref={cancel} className="text" onClick={onCancel}>
          Cancel
        </button>
      </span>
    </div>
  );
}
