import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export const api = createClient<paths>({ baseUrl: '/api' });

export type Schemas = components['schemas'];
export type DocumentSummary = Schemas['DocumentSummary'];
export type DocumentDetail = Schemas['DocumentDetail'];
export type Link = Schemas['Link'];
export type View = Schemas['View'];

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const OFFLINE = 'The server could not be reached. Check your connection and try again.';

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Returns the body of a successful call and throws the API's message otherwise. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await call.catch(() => {
    throw new RequestError(0, OFFLINE);
  });
  if (!response.ok) {
    const message = (error as { message?: string } | undefined)?.message;
    throw new RequestError(response.status, message ?? OFFLINE);
  }
  return data as T;
}

/** Sends the browser to sign in again, and back here afterwards. */
export function signInAgain() {
  const next = window.location.pathname;
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
}

/** A part is safe to send twice, so a dropped connection is retried. */
async function putPart(url: string, body: Blob) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body,
    }).catch(() => undefined);
    if (response?.ok) return;
    const retry = !response || response.status === 429 || response.status >= 500;
    if (!retry || attempt === 3) {
      if (response?.status === 401) signInAgain();
      throw new RequestError(response?.status ?? 0, 'The upload failed. Try again.');
    }
    await new Promise((done) => setTimeout(done, attempt * 800));
  }
}

export async function uploadDocument(file: File, onProgress: (fraction: number) => void) {
  const { id, partSize } = await unwrap(api.POST('/v1/documents', { body: { name: file.name, size: file.size } }));
  try {
    for (let index = 0; index * partSize < file.size; index++) {
      await putPart(`/api/v1/documents/${id}/parts/${index}`, file.slice(index * partSize, (index + 1) * partSize));
      onProgress(Math.min(1, ((index + 1) * partSize) / file.size));
    }
    return await unwrap(api.POST('/v1/documents/{id}/complete', { params: { path: { id } } }));
  } catch (error) {
    // An unfinished upload would otherwise count against the storage limit, unseen.
    void api.DELETE('/v1/documents/{id}', { params: { path: { id } } }).catch(() => {});
    throw error;
  }
}
