export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    /** 0 when the server could not be reached at all. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
}

/** Every call to our API. Any failure becomes an ApiError with a message fit to show a fan. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, token, timeoutMs = 15_000 } = options;
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? null : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'We could not reach the server. Check your connection.');
  }

  const data = (await response.json().catch(() => null)) as unknown;
  if (response.ok && data !== null) return data as T;
  const { code, message } = readError(data);
  throw new ApiError(response.status, code, message);
}

function readError(data: unknown): { code: string; message: string } {
  const error = (data as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  return {
    code: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
    message:
      typeof error?.message === 'string'
        ? error.message
        : 'Something went wrong. Please try again.',
  };
}
