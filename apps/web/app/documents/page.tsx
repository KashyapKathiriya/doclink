'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Header } from '@/components/Header';
import { Envelope } from '@/components/Paper';
import { useLoad } from '@/components/useLoad';
import { api, unwrap, uploadDocument, type DocumentSummary } from '@/lib/api/client';
import { displayName, formatWhen, plural } from '@/lib/format';

const load = () => unwrap(api.GET('/v1/documents'));
const MAX_BYTES = 15 * 1024 * 1024;
const SEARCH_FROM = 8;

/** Checked here first, so the answer is immediate and names the file. */
function problemWith(file: File) {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    return `${file.name} is not a PDF. Export it as a PDF and try again.`;
  }
  if (!file.size) return `${file.name} is empty.`;
  if (file.size > MAX_BYTES) return `${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 15 MB.`;
}

const status = (document: DocumentSummary) => {
  if (!document.linkCount) return 'No link yet';
  const links = plural(document.linkCount, 'link');
  return document.lastViewedAt ? `Read ${formatWhen(document.lastViewedAt)} · ${links}` : `Not opened yet · ${links}`;
};

export default function Documents() {
  const router = useRouter();
  const { data, error } = useLoad(load);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [over, setOver] = useState(false);
  const [query, setQuery] = useState('');
  const here = useRef(true);
  const uploading = progress !== null;

  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  // Closing the tab would abandon the upload.
  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uploading]);

  async function upload(file: File | undefined) {
    if (!file || uploading) return;
    const problem = problemWith(file);
    setUploadError(problem ?? '');
    if (problem) return;
    setProgress(0);
    try {
      const document = await uploadDocument(file, setProgress);
      // Someone who has moved on is not pulled back.
      if (here.current) router.push(`/documents/${document.id}`);
    } catch (cause) {
      setUploadError(`${file.name}: ${(cause as Error).message}`);
      setProgress(null);
    }
  }

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    void upload(event.target.files?.[0]);
    event.target.value = '';
  };

  const drag = (event: DragEvent, inside: boolean) => {
    event.preventDefault();
    setOver(inside);
    if (inside) setUploadError('');
  };

  const empty = data?.length === 0;
  const shown = data?.filter((document) => displayName(document.name).toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <title>Your documents · Sentleaf</title>
      <Header />
      <main
        className="page"
        onDragOver={(event) => drag(event, true)}
        onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && drag(event, false)}
        onDrop={(event) => {
          drag(event, false);
          void upload(event.dataTransfer.files[0]);
        }}
      >
        {empty ? (
          <div className="welcome">
            <Envelope />
            <h1>What are you sending?</h1>
            <p className="muted">Upload a PDF and get a link for each person you send it to.</p>
          </div>
        ) : (
          <h1>Your documents</h1>
        )}
        <label className={over ? 'drop over' : 'drop'}>
          {progress === null ? (
            <>
              <strong>Choose a PDF</strong>
              <span>or drop one anywhere on this page. Up to 15 MB and 200 pages.</span>
            </>
          ) : (
            <>
              <strong role="status">Uploading {Math.round(progress * 100)}%</strong>
              <span className="meter" role="progressbar" aria-label="Upload" aria-valuenow={Math.round(progress * 100)}>
                <span style={{ width: `${progress * 100}%` }} />
              </span>
            </>
          )}
          <input className="sr-only" type="file" accept="application/pdf" onChange={choose} disabled={uploading} />
        </label>
        {uploadError && (
          <p className="error" role="alert">
            {uploadError}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!data && !error && <div className="skeleton" role="status" aria-label="Loading" />}
        {data && data.length >= SEARCH_FROM && (
          <label className="search">
            Search
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        )}
        {shown && shown.length > 0 && (
          <ul className="docs">
            {shown.map((document) => (
              <li key={document.id}>
                <NextLink href={`/documents/${document.id}`}>
                  <span className="monogram" aria-hidden="true">
                    {displayName(document.name).charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <h2 title={document.name}>{displayName(document.name)}</h2>
                    <span className="muted small">
                      {plural(document.pageCount, 'page')} · {status(document)}
                    </span>
                  </div>
                  <span className={document.viewCount ? 'tally' : 'tally none'}>
                    {document.viewCount || '—'}
                    <small>{document.viewCount === 1 ? 'visit' : 'visits'}</small>
                  </span>
                </NextLink>
              </li>
            ))}
          </ul>
        )}
        {shown && !empty && shown.length === 0 && <p className="muted">No document has that name.</p>}
      </main>
    </>
  );
}
