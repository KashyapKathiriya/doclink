import type { View } from '@/lib/api/client';
import { formatDate, formatSeconds, plural } from '@/lib/format';
import { PageBars } from './PageBars';

const timeSpent = (view: View) => view.pages.reduce((sum, page) => sum + page.seconds, 0);

export function ViewReport({ pageCount, views }: { pageCount: number; views: View[] }) {
  const seconds = Array<number>(pageCount).fill(0);
  for (const view of views) for (const { page, seconds: time } of view.pages) seconds[page - 1]! += time;
  const total = seconds.reduce((sum, time) => sum + time, 0);
  const top = seconds.indexOf(Math.max(...seconds)) + 1;

  return (
    <section aria-label="Reading report">
      <dl className="stats">
        <div>
          <dt>Views</dt>
          <dd>{views.length}</dd>
        </div>
        <div>
          <dt>Time reading</dt>
          <dd>{formatSeconds(total)}</dd>
        </div>
        <div>
          <dt>Most read</dt>
          <dd>{total ? `Page ${top}` : '-'}</dd>
        </div>
      </dl>
      <PageBars seconds={seconds} />
      <ul className="visits">
        {views.map((view) => (
          <li key={view.id}>
            <span>
              {formatDate(view.startedAt)} <span className="muted">on a {view.device.toLowerCase()}</span>
            </span>
            <span className="muted">
              {view.pages.length} of {plural(pageCount, 'page')}, {formatSeconds(timeSpent(view))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
