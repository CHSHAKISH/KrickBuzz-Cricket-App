/**
 * What the contract tests use to talk to a server. On purpose, nothing here comes from our
 * own code: these tests see what an evaluator sees.
 *
 *   CONTRACT_URL    the server to test
 *   CONTRACT_WRITE  yes: also create test accounts, predictions and chat messages
 *   CONTRACT_ADMIN_EMAIL, CONTRACT_ADMIN_PASSWORD  also test what an admin may do
 */
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';

export const BASE = (process.env.CONTRACT_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const isLocal = ['localhost', '127.0.0.1'].includes(new URL(BASE).hostname);
/** A public site must not fill up with test accounts by accident. */
export const MAY_WRITE = (process.env.CONTRACT_WRITE ?? (isLocal ? 'yes' : 'no')) === 'yes';
export const ADMIN = {
  email: process.env.CONTRACT_ADMIN_EMAIL ?? '',
  password: process.env.CONTRACT_ADMIN_PASSWORD ?? '',
};

export interface Ball {
  type: string;
  seq: number;
  run: number;
  innings: number;
  over: number;
  ball: number;
  legal: boolean;
  striker: string;
  runs: number;
  batRuns: number;
  wicket: object | null;
  commentary: string;
  at: string;
  score: { runs: number; wickets: number; overs: string; runRate: number; legalBalls: number };
}

export interface Reply<T> {
  status: number;
  headers: Headers;
  body: T;
}

export async function call<T = Record<string, unknown>>(
  method: 'GET' | 'POST',
  path: string,
  { body, token }: { body?: unknown; token?: string } = {},
): Promise<Reply<T>> {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token !== undefined && { Authorization: `Bearer ${token}` }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: response.status, headers: response.headers, body: (await response.json()) as T };
}

export async function ballsSince(since: number): Promise<Ball[]> {
  const { body } = await call<{ balls: Ball[] }>('GET', `/api/matches/demo/balls?since=${since}`);
  return body.balls;
}

export async function newestBall(): Promise<Ball> {
  const { body } = await call<{ lastSeq: number }>('GET', '/api/matches/demo');
  const ball = (await ballsSince(body.lastSeq - 1)).at(-1);
  if (!ball) throw new Error('The demo match has no balls.');
  return ball;
}

export interface Fan {
  token: string;
  user: { id: string; name: string; email: string; role: string };
}
export const newAccount = () => ({
  email: `contract-${randomUUID()}@example.com`,
  password: 'contract-test-password',
  name: 'Contract Test',
});
export async function newFan(): Promise<Fan> {
  const { body } = await call<Fan>('POST', '/api/auth/signup', { body: newAccount() });
  return body;
}

interface Message {
  type: string;
  [field: string]: unknown;
}

/** One phone connected to the live feed. */
export class Feed {
  readonly messages: Message[] = [];
  private readonly socket: WebSocket;

  constructor(since?: number) {
    const query = since === undefined ? '' : `&since=${since}`;
    this.socket = new WebSocket(`${BASE.replace(/^http/, 'ws')}/ws?matchId=demo${query}`);
    this.socket.on('message', (data: Buffer) => {
      this.messages.push(JSON.parse(data.toString()) as Message);
    });
  }

  opened(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket.once('open', resolve);
      this.socket.once('error', reject);
    });
  }

  get balls(): Ball[] {
    return this.messages.filter(({ type }) => type === 'ball') as unknown as Ball[];
  }

  close(): void {
    this.socket.terminate();
  }
}

/** Asks again and again until there is an answer. */
export async function until<T>(
  read: () => T | null | undefined | false | Promise<T | null | undefined | false>,
  timeoutMs = 80_000,
): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== null && value !== undefined && value !== false) return value;
    if (Date.now() > end) throw new Error('It did not happen in time.');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
