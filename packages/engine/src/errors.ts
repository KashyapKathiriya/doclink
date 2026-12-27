/** A failure the caller can show to a person. `status` is the matching HTTP status. */
export class EngineError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = () => new EngineError(404, 'not_found', 'Not found.');
