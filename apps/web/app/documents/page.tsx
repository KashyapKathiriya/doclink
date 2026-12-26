'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ChangeEvent } from 'react';
import { Header } from '@/components/Header';
import { useLoad } from '@/components/useLoad';
import { api, unwrap, uploadDocument } from '@/lib/api/client';
import { formatDate, formatSize, plural } from '@/lib/format';

const load = () => unwrap(api.GET('/v1/documents'));

export default function Documents() {
  const router = useRouter();
  const { data, error } = useLoad(load);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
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

  return (
    <main className="page">
      <Header />
      <h1>Documents</h1>
      <div className="card">
        <label>
          Upload a PDF, up to 15 MB
          <input type="file" accept="application/pdf" onChange={upload} disabled={progress !== null} />
        </label>
        {progress !== null && <p className="muted">Uploading {Math.round(progress * 100)}%</p>}
        {uploadError && (
          <p className="error" role="alert">
            {uploadError}
          </p>
        )}
      </div>
      {error && <p className="error">{error}</p>}
      {data?.length === 0 && <p className="muted">Nothing uploaded yet.</p>}
      {data?.map((document) => (
        <div className="card" key={document.id}>
          <NextLink href={`/documents/${document.id}`}>{document.name}</NextLink>
          <div className="muted">
            {plural(document.pageCount, 'page')}, {formatSize(document.size)}, added {formatDate(document.createdAt)}.{' '}
            {plural(document.linkCount, 'link')}, {plural(document.viewCount, 'view')}.
          </div>
        </div>
      ))}
    </main>
  );
}
