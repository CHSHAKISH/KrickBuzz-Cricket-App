import { STATUS_CODES, type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { liveQuerySchema, type Ball, type MatchMessage, type Welcome } from '@krikbuzz/shared';
import { WebSocket, WebSocketServer } from 'ws';
import type { BallFeed, FeedListener } from '../../application/ball-feed.js';
import type { Log } from '../../application/ports.js';
import { addressOf } from '../client-address.js';
import { encodeTextFrame } from './text-frame.js';

export interface LiveHubOptions {
  trustedProxies: number;
  /** Protects the memory of a small server. */
  maxConnections: number;
  /** High enough for a 50-client test, or an office, behind one address. */
  maxPerAddress: number;
  heartbeatMs: number;
  /** Unsent data one fan may pile up before we disconnect them. */
  maxBufferedBytes: number;
}

/** Fans only listen. This leaves room for a stray "ping" but not for a flood. */
const MAX_INCOMING_BYTES = 1_024;
const MAX_INCOMING_PER_HEARTBEAT = 50;

const CLOSE = { goingAway: 1001, policy: 1008, serverError: 1011 } as const;

interface Connection {
  readonly socket: WebSocket;
  readonly transport: Duplex;
  readonly matchId: string;
  /** Cleared at each heartbeat and set again by the reply. */
  alive: boolean;
  incoming: number;
}

/** Keeps the open connections of this process and gives each one its match feed. */
export class LiveHub {
  private readonly server = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_INCOMING_BYTES,
    clientTracking: false,
    // Compressing every small message for every fan costs far more CPU than it saves.
    // It must stay off: `follow` writes frames that are not compressed.
    perMessageDeflate: false,
  });
  /** Each message is encoded once, however many fans are watching. */
  private readonly frames = new WeakMap<MatchMessage, Buffer>();
  private readonly connections = new Set<Connection>();
  private readonly perAddress = new Map<string, number>();
  private readonly heartbeat: NodeJS.Timeout;
  private closing = false;

  constructor(
    private readonly feeds: ReadonlyMap<string, BallFeed>,
    private readonly log: Log,
    private readonly options: LiveHubOptions,
  ) {
    this.heartbeat = setInterval(() => {
      this.checkConnections();
    }, options.heartbeatMs);
  }

  get size(): number {
    return this.connections.size;
  }

  /** Handles the `upgrade` event of the HTTP server. */
  readonly upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    // Until ws takes over, an unhandled socket error would crash the process.
    const ignore = () => undefined;
    socket.on('error', ignore);

    const url = URL.parse(req.url ?? '', 'http://localhost');
    if (url?.pathname !== '/ws') {
      refuse(socket, 404, 'ROUTE_NOT_FOUND');
      return;
    }
    const query = liveQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!query.success) {
      refuse(socket, 400, 'INVALID_INPUT');
      return;
    }
    const { matchId, since } = query.data;
    const feed = this.feeds.get(matchId);
    if (!feed) {
      refuse(socket, 404, 'MATCH_NOT_FOUND');
      return;
    }
    const address = addressOf(req, this.options.trustedProxies);
    if (this.closing || this.connections.size >= this.options.maxConnections) {
      refuse(socket, 503, 'BUSY');
      return;
    }
    if ((this.perAddress.get(address) ?? 0) >= this.options.maxPerAddress) {
      refuse(socket, 429, 'RATE_LIMITED');
      return;
    }
    this.server.handleUpgrade(req, socket, head, (ws) => {
      socket.off('error', ignore);
      const connection = { socket: ws, transport: socket, matchId, alive: true, incoming: 0 };
      this.accept(connection, address);
      this.follow(connection, feed, since);
    });
  };

  /**
   * Sends something other than a ball to every fan of its match. Such messages have no
   * number and are not replayed: a fan who was away loads the newest state instead.
   */
  broadcast(message: Exclude<MatchMessage, Ball>): void {
    for (const connection of this.connections) {
      if (connection.matchId === message.matchId) this.send(connection, message);
    }
  }

  /** Tells every client to reconnect elsewhere, then drops any that do not answer. */
  async close(graceMs = 1_000): Promise<void> {
    this.closing = true;
    clearInterval(this.heartbeat);
    const open = [...this.connections];
    const closed = open.map(
      ({ socket }) =>
        new Promise<void>((resolve) => {
          socket.once('close', () => {
            resolve();
          });
        }),
    );
    for (const { socket } of open) socket.close(CLOSE.goingAway, 'Server is restarting');
    const timer = setTimeout(() => {
      for (const { socket } of this.connections) socket.terminate();
    }, graceMs);
    await Promise.all(closed);
    clearTimeout(timer);
  }

  private accept(connection: Connection, address: string): void {
    const { socket } = connection;
    this.connections.add(connection);
    this.perAddress.set(address, (this.perAddress.get(address) ?? 0) + 1);

    socket.on('close', () => {
      this.connections.delete(connection);
      const left = (this.perAddress.get(address) ?? 1) - 1;
      if (left > 0) this.perAddress.set(address, left);
      else this.perAddress.delete(address);
    });
    // For example a lost network or an oversized message; `close` always follows.
    socket.on('error', (err) => {
      this.log.info({ reason: err.message }, 'fan connection failed');
    });
    socket.on('pong', () => {
      connection.alive = true;
    });
    socket.on('message', () => {
      connection.incoming += 1;
      if (connection.incoming > MAX_INCOMING_PER_HEARTBEAT) {
        socket.close(CLOSE.policy, 'Too many messages');
      }
    });
  }

  private follow(connection: Connection, feed: BallFeed, since: number | undefined): void {
    const { socket, transport, matchId } = connection;
    const listener: FeedListener = {
      isOpen: () => socket.readyState === WebSocket.OPEN,
      welcome: ({ lastSeq, gap }) => {
        const serverTime = new Date().toISOString();
        const welcome: Welcome = { type: 'welcome', matchId, lastSeq, gap, serverTime };
        socket.send(JSON.stringify(welcome));
      },
      live: (ball) => {
        this.send(connection, ball);
      },
      replay: (balls) =>
        new Promise((resolve) => {
          if (balls.length === 0 || !listener.isOpen()) {
            resolve();
            return;
          }
          // Waiting until the batch has left keeps a slow phone from filling our
          // memory, and lets live balls for other fans go out in between.
          transport.write(Buffer.concat(balls.map((ball) => this.frameOf(ball))), () => {
            resolve();
          });
        }),
    };
    socket.on('close', () => {
      feed.leave(listener);
    });
    feed.join(since, listener).catch((err: unknown) => {
      this.log.error({ err, matchId }, 'could not replay balls');
      socket.close(CLOSE.serverError, 'Please reconnect');
    });
  }

  private send({ socket, transport, matchId }: Connection, message: MatchMessage): void {
    // A phone on a very poor network cannot keep up, and storing messages for it would
    // slowly use up our memory. It reconnects with its last `seq` and misses no ball.
    if (socket.bufferedAmount > this.options.maxBufferedBytes) {
      this.log.info({ matchId, buffered: socket.bufferedAmount }, 'dropped a slow fan');
      socket.terminate();
      return;
    }
    if (socket.readyState === WebSocket.OPEN) transport.write(this.frameOf(message));
  }

  private frameOf(message: MatchMessage): Buffer {
    let frame = this.frames.get(message);
    if (frame === undefined) {
      frame = encodeTextFrame(JSON.stringify(message));
      this.frames.set(message, frame);
    }
    return frame;
  }

  /** A phone that loses its network says nothing, so silence is the only sign. */
  private checkConnections(): void {
    for (const connection of this.connections) {
      if (!connection.alive) {
        connection.socket.terminate();
        continue;
      }
      connection.alive = false;
      connection.incoming = 0;
      connection.socket.ping();
    }
  }
}

function refuse(socket: Duplex, status: number, code: string): void {
  const text = STATUS_CODES[status] ?? 'Error';
  const body = JSON.stringify({ error: { code, message: text } });
  socket.end(
    `HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: application/json\r\n` +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
  );
}
