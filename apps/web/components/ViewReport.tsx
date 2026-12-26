import type { View } from '@/lib/api/client';
import { formatDate, formatSeconds, plural } from '@/lib/format';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PageBars } from './PageBars';
import { Sheet } from './pdf';

const timeSpent = (view: View) => view.pages.reduce((sum, page) => sum + page.seconds, 0);

type Props = { pageCount: number; views: View[]; pdf?: PDFDocumentProxy };

export function ViewReport({ pageCount, views, pdf }: Props) {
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
      {pdf ? <Thumbnails pdf={pdf} seconds={seconds} /> : <PageBars seconds={seconds} />}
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

/** Each page as it looks, with its share of the reading time underneath. */
function Thumbnails({ pdf, seconds }: { pdf: PDFDocumentProxy; seconds: number[] }) {
  const longest = Math.max(1, ...seconds);
  return (
    <ul className="thumbs">
      {seconds.map((time, index) => (
        <li key={index} className={time === longest ? 'top' : undefined}>
          <Sheet pdf={pdf} number={index + 1} />
          <span className="track">
            <span className="fill" style={{ width: `${(time / longest) * 100}%` }} />
          </span>
          <span className="caption">
            <span>Page {index + 1}</span>
            <span className="mono">{time ? formatSeconds(time) : '-'}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
