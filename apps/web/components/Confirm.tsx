'use client';

type Props = { question: string; action: string; onConfirm: () => void; onCancel: () => void };

/** An inline second step for actions that cannot be undone. */
export function Confirm({ question, action, onConfirm, onCancel }: Props) {
  return (
    <div className="confirm row" role="group" aria-label={question}>
      <span>{question}</span>
      <span className="actions">
        <button className="text" onClick={onCancel}>
          Cancel
        </button>
        <button onClick={onConfirm}>{action}</button>
      </span>
    </div>
  );
}
