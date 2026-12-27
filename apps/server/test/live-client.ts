import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  liveMessageSchema,
  type Ball,
  type LeaderboardMessage,
  type LiveMessage,
  type Welcome,
} from '@krikbuzz/shared';
import { WebSocket } from 'ws';
import type { LiveHub } from '../src/interfaces/ws/live-hub.js';

export async function listen(hub: LiveHub): Promise<{ server: Server; port: number }> {
  const server = createServer();
  server.on('upgrade', hub.upgrade);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

/** A fan's app: remembers everything it received, in order. */
export class LiveClient {
  readonly messages: LiveMessage[] = [];
  readonly socket: WebSocket;
  closeCode: number | undefined;

  constructor(port: number, query: string, options: { autoPong?: boolean } = {}) {
    this.socket = new WebSocket(`ws://localhost:${port}/ws?${query}`, options);
    this.socket.on('message', (data: Buffer) => {
      this.messages.push(liveMessageSchema.parse(JSON.parse(data.toString())));
    });
    this.socket.on('close', (code) => {
      this.closeCode = code;
    });
    this.socket.on('error', () => undefined);
  }

  get balls(): Ball[] {
    return this.messages.filter((message) => message.type === 'ball');
  }

  get seqs(): number[] {
    return this.balls.map(({ seq }) => seq);
  }

  get welcome(): Welcome | undefined {
    return this.messages.find((message) => message.type === 'welcome');
  }
}

/** The HTTP status of a refused connection. */
export function refusedStatus(port: number, path: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://localhost:${port}${path}`);
    socket.on('unexpected-response', (_req, res) => {
      res.resume();
      resolve(res.statusCode);
    });
    socket.on('open', () => {
      socket.terminate();
      reject(new Error('The connection was accepted.'));
    });
    socket.on('error', () => undefined);
  });
}

export function makeBall(seq: number, matchId = 'demo'): Ball {
  return {
    type: 'ball',
    matchId,
    seq,
    run: 1,
    innings: 1,
    over: 1,
    ball: 1,
    legal: true,
    striker: 'A',
    nonStriker: 'B',
    bowler: 'C',
    runs: 1,
    batRuns: 1,
    extra: null,
    wicket: null,
    score: { runs: 1, wickets: 0, legalBalls: 1, overs: '0.1', runRate: 6, target: null },
    commentary: 'C to A.',
    at: '2026-12-26T10:00:00.000Z',
  };
}

export function makeLeaderboard(matchId = 'demo'): LeaderboardMessage {
  return {
    type: 'leaderboard',
    matchId,
    run: 1,
    innings: 1,
    over: 4,
    runs: 7,
    bucket: '6-10',
    leaderboard: [{ rank: 1, userId: 'u', name: 'Asha', points: 10, scored: 1, correct: 1 }],
  };
}
