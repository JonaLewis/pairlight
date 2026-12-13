/** An expected failure with an HTTP status. Routes turn these into JSON responses. */
export class DomainError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 429,
    message: string,
  ) {
    super(message);
  }
}

// 404, not 403, for things the caller can't see: never confirm that a hidden row exists.
export const notFound = () => new DomainError(404, "not found");
export const badRequest = (m: string) => new DomainError(400, m);
export const conflict = (m: string) => new DomainError(409, m);
