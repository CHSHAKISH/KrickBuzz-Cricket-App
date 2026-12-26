import { STATUS_CODES, type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { liveQuerySchema, type Welcome } from '@krikbuzz/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Log, MatchMessage } from '../../application/ports.js';
import { addressOf } from '../client-address.js';

export interface LiveHubOptions {
  trustedProxies: number;
  /** Protects the memory of a small server. */
  maxConnections: number;
  /** High enough for a 50-client test, or an office, behind one address. */
  maxPerAddress: number;
  heartbeatMs: number;
}

/** Fans only listen. This leaves room for a stray "ping" but not for a flood. */
const MAX_INCOMING_BYTES = 1_024;
const MAX_INCOMING_PER_HEARTBEAT = 50;

const CLOSE = { goingAway: 1001, policy: 1008 } as const;

interface Connection {
  readonly socket: WebSocket;
  /** Cleared at each heartbeat and set again by the reply. */
  alive: boolean;
  incoming: number;
}

/** Keeps the open connections of this process and sends messages to everyone in a match. */
export class LiveHub {
  private readonly server = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_INCOMING_BYTES,
    clientTracking: false,
    // Compressing every small message for every fan costs far more CPU than it saves.
    perMessageDeflate: false,
  });
  private readonly rooms: ReadonlyMap<string, Set<Connection>>;
  private readonly connections = new Set<Connection>();
  private readonly perAddress = new Map<string, number>();
  private readonly heartbeat: NodeJS.Timeout;
  private closing = false;

  constructor(
    matchIds: readonly string[],
    private readonly log: Log,
    private readonly options: LiveHubOptions,
  ) {
    this.rooms = new Map(matchIds.map((id) => [id, new Set()]));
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
    const room = this.rooms.get(query.data.matchId);
    if (!room) {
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
      this.accept(ws, address, query.data.matchId, room);
    });
  };

  broadcast(message: MatchMessage): void {
    // Turned into text once, however many fans are watching.
    const text = JSON.stringify(message);
    for (const { socket } of this.rooms.get(message.matchId) ?? []) socket.send(text);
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

  private accept(socket: WebSocket, address: string, matchId: string, room: Set<Connection>): void {
    const connection: Connection = { socket, alive: true, incoming: 0 };
    this.connections.add(connection);
    this.perAddress.set(address, (this.perAddress.get(address) ?? 0) + 1);

    socket.on('close', () => {
      room.delete(connection);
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

    const welcome: Welcome = {
      type: 'welcome',
      matchId,
      lastSeq: 0,
      gap: false,
      serverTime: new Date().toISOString(),
    };
    socket.send(JSON.stringify(welcome));
    room.add(connection);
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
