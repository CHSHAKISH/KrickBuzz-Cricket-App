export type ErrorKind =
  | 'invalid_input'
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rejected_content'
  | 'rate_limited'
  | 'unavailable';

/**
 * An expected failure that is safe to describe to the caller.
 * It knows nothing about HTTP; the interface layer maps `kind` to a status code.
 */
export class AppError extends Error {
  override readonly name = 'AppError';

  constructor(
    readonly kind: ErrorKind,
    /** Stable, machine-readable identifier such as `OVER_LOCKED`. */
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
