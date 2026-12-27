/** A decorative page. It never shows the reader's document before they choose to open it. */
export function MockPage({ kind = 'cover' }: { kind?: 'cover' | 'text' | 'chart' | 'table' }) {
  const lines = { cover: 3, text: 11, chart: 2, table: 9 }[kind];
  return (
    <div className={`mock ${kind}`} aria-hidden="true">
      {kind === 'cover' && <b />}
      <i className="title" />
      {kind === 'chart' && [0, 1, 2, 3].map((step) => <em key={step} style={{ marginLeft: `${10 + step * 14}%` }} />)}
      {Array.from({ length: lines }, (_, line) => (
        <i key={line} />
      ))}
    </div>
  );
}

export const Envelope = () => (
  <div className="envelope" aria-hidden="true">
    <MockPage />
  </div>
);
