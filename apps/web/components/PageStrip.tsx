'use client';

import { useState } from 'react';
import { formatSeconds } from '@/lib/format';

/** Reading time across the whole document at a glance: one bar a page. */
export function PageStrip({ seconds, names, top }: { seconds: number[]; names: (string | null)[]; top: number }) {
  const [over, setOver] = useState<number>();
  const longest = Math.max(1, ...seconds);
  const name = (index: number) => (names[index] ? `${index + 1}. ${names[index]}` : `Page ${index + 1}`);
  const time = (index: number) => (seconds[index] ? formatSeconds(seconds[index]!) : 'not opened');
  const read = seconds.filter(Boolean).length;
  const shown = over ?? top;

  return (
    <figure className="strip">
      <div
        className="bars"
        role="img"
        aria-label={`${read} of ${seconds.length} pages read. Longest: ${name(top)}, ${time(top)}.`}
        onPointerLeave={() => setOver(undefined)}
      >
        {seconds.map((value, index) => (
          <span key={index} onPointerEnter={() => setOver(index)} onPointerDown={() => setOver(index)}>
            <i
              className={index === top ? 'top' : value ? undefined : 'unread'}
              style={{ height: value ? `${Math.max(8, (value / longest) * 100)}%` : 2 }}
            />
          </span>
        ))}
      </div>
      <figcaption className="small muted">
        <span>
          {name(shown)}: {time(shown)}
        </span>
        <span>
          {read} of {seconds.length} pages read
        </span>
      </figcaption>
    </figure>
  );
}
