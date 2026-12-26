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

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Returns the body of a successful call and throws the API's message otherwise. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) {
    const message = (error as { message?: string } | undefined)?.message;
    throw new RequestError(response.status, message ?? 'The server could not be reached.');
  }
  return data as T;
}

export async function uploadDocument(file: File, onProgress: (fraction: number) => void) {
  const { id, partSize } = await unwrap(api.POST('/v1/documents', { body: { name: file.name, size: file.size } }));
  for (let index = 0; index * partSize < file.size; index++) {
    const response = await fetch(`/api/v1/documents/${id}/parts/${index}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: file.slice(index * partSize, (index + 1) * partSize),
    });
    if (!response.ok) throw new RequestError(response.status, 'The upload failed. Try again.');
    onProgress(Math.min(1, ((index + 1) * partSize) / file.size));
  }
  return unwrap(api.POST('/v1/documents/{id}/complete', { params: { path: { id } } }));
}
