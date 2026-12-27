import { AiModelError } from '../../application/ai/ports.js';

/** With a wrong key or an exhausted allowance, trying again soon is pointless. */
const REFUSED_PAUSE_MS = 10 * 60_000;
const BUSY_PAUSE_MS = 60_000;
const MAX_PAUSE_MS = 60 * 60_000;

/**
 * Sends a request to an AI provider. Errors carry only the status, never the
 * answer: some providers repeat the key or the text of the request in it.
 */
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: object,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  });
  if (response.ok) return response.json();
  await response.body?.cancel();
  const { status } = response;
  if (status === 429) throw new AiModelError('HTTP 429', pauseFrom(response.headers));
  if (status === 401 || status === 403) throw new AiModelError(`HTTP ${status}`, REFUSED_PAUSE_MS);
  throw new AiModelError(`HTTP ${status}`);
}

function pauseFrom(headers: Headers): number {
  const seconds = Number(headers.get('retry-after') ?? NaN);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1_000, MAX_PAUSE_MS)
    : BUSY_PAUSE_MS;
}
