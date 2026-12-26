'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ChangeEvent, type DragEvent } from 'react';
import { Header } from '@/components/Header';
import { FileIcon, UploadIcon } from '@/components/Icons';
import { useLoad } from '@/components/useLoad';
import { api, unwrap, uploadDocument } from '@/lib/api/client';
import { formatDate, formatSize, plural } from '@/lib/format';

const load = () => unwrap(api.GET('/v1/documents'));

export default function Documents() {
  const router = useRouter();
  const { data, error } = useLoad(load);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [over, setOver] = useState(false);

  async function upload(file: File | undefined) {
    if (!file || progress !== null) return;
    setUploadError('');
    setProgress(0);
    try {
      const document = await uploadDocument(file, setProgress);
      router.push(`/documents/${document.id}`);
    } catch (cause) {
      setUploadError((cause as Error).message);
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
  };

  return (
    <main className="page">
      <Header />
      <div className="stack">
        <h1>Documents</h1>
        <label
          className={over ? 'drop over' : 'drop'}
          onDragOver={(event) => drag(event, true)}
          onDragLeave={(event) => drag(event, false)}
          onDrop={(event) => {
            drag(event, false);
            void upload(event.dataTransfer.files[0]);
          }}
        >
          <span className="tile">
            <UploadIcon />
          </span>
          {progress === null ? (
            <>
              <strong>Drop a PDF here or choose a file</strong>
              <span className="muted">Up to 15 MB and 200 pages</span>
            </>
          ) : (
            <>
              <strong>Uploading {Math.round(progress * 100)}%</strong>
              <span className="meter">
                <span style={{ width: `${progress * 100}%` }} />
              </span>
            </>
          )}
          <input
            className="sr-only"
            type="file"
            accept="application/pdf"
            onChange={choose}
            disabled={progress !== null}
          />
        </label>
        {uploadError && (
          <p className="error" role="alert">
            {uploadError}
          </p>
        )}
        {error && <p className="error">{error}</p>}
        {!data && !error && <div className="card skeleton" style={{ height: 76 }} aria-label="Loading" />}
        {data?.length === 0 && <p className="muted">No documents yet. Your uploads will be listed here.</p>}
        <ul className="docs">
          {data?.map((document) => (
            <li key={document.id}>
              <NextLink href={`/documents/${document.id}`} className="card doc">
                <span className="tile">
                  <FileIcon />
                </span>
                <span className="info">
                  <strong>{document.name}</strong>
                  <span className="muted">
                    {plural(document.pageCount, 'page')}, {formatSize(document.size)}, added{' '}
                    {formatDate(document.createdAt)}
                  </span>
                </span>
                <span className="count">
                  <b>{document.viewCount}</b>
                  <span>{document.viewCount === 1 ? 'view' : 'views'}</span>
                </span>
                <span className="count">
                  <b>{document.linkCount}</b>
                  <span>{document.linkCount === 1 ? 'link' : 'links'}</span>
                </span>
              </NextLink>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
