import { formatSeconds } from '@/lib/format';

/** One bar per page, scaled to the page that was read the longest. */
export function PageBars({ seconds }: { seconds: number[] }) {
  const longest = Math.max(1, ...seconds);
  return (
    <ul className="pages">
      {seconds.map((time, index) => (
        <li key={index}>
          <span>Page {index + 1}</span>
          <span className="track">
            <span className="fill" style={{ width: `${(time / longest) * 100}%` }} />
          </span>
          <span className="time">{time ? formatSeconds(time) : '-'}</span>
        </li>
      ))}
    </ul>
  );
}
