import { randomUUID } from 'node:crypto';
import { matchMessageSchema, type MatchMessage } from '@krikbuzz/shared';
import { createClient } from 'redis';
import { z } from 'zod';
import type { Log, MessageBus } from '../../application/ports.js';
import { InMemoryMessageBus } from './in-memory-bus.js';

const envelopeSchema = z.object({ origin: z.string(), message: matchMessageSchema });

export interface RedisBusOptions {
  url: string;
  log: Log;
  channel?: string;
}

/**
 * Shares messages between servers. Fans on this server are served directly and
 * never wait for Redis. If Redis is down, other servers find the balls in the
 * database instead (see BallFeed), so an outage makes them later, not lost.
 */
export class RedisMessageBus implements MessageBus {
  private readonly local = new InMemoryMessageBus();
  /** Lets a server skip its own messages when Redis sends them back. */
  private readonly origin = randomUUID();
  private readonly publisher;
  private readonly subscriber;
  private readonly channel: string;
  private readonly log: Log;
  private healthy = true;
  /** Set only once Redis confirms; the client's own flag turns on when we merely ask. */
  private subscribed = false;

  constructor({ url, log, channel = 'krikbuzz:live' }: RedisBusOptions) {
    this.channel = channel;
    this.log = log;
    const socket = {
      connectTimeout: 5_000,
      reconnectStrategy: (retries: number) => Math.min(250 * 2 ** retries, 5_000),
    };
    // Old balls are worthless after an outage, so they are not queued up meanwhile.
    this.publisher = createClient({ url, socket, disableOfflineQueue: true });
    // Redis does not let one connection both subscribe and publish.
    this.subscriber = createClient({ url, socket });
    for (const client of [this.publisher, this.subscriber]) {
      client.on('error', (err: unknown) => {
        this.report(err);
      });
      client.on('ready', () => {
        if (!this.healthy) this.log.info({}, 'redis is available again');
        this.healthy = true;
      });
    }
  }

  /** Connects in the background, so the server starts even while Redis is down. */
  start(): void {
    const connect = async () => {
      await Promise.all([this.publisher.connect(), this.subscriber.connect()]);
      await this.subscriber.subscribe(this.channel, (text) => {
        this.receive(text);
      });
      this.subscribed = true;
    };
    connect().catch((err: unknown) => {
      this.report(err);
    });
  }

  get isReady(): boolean {
    return this.publisher.isReady && this.subscriber.isReady && this.subscribed;
  }

  publish(message: MatchMessage): void {
    this.local.publish(message);
    if (!this.publisher.isReady) return;
    this.publisher
      .publish(this.channel, JSON.stringify({ origin: this.origin, message }))
      .catch((err: unknown) => {
        this.report(err);
      });
  }

  subscribe(handler: (message: MatchMessage) => void): () => void {
    return this.local.subscribe(handler);
  }

  close(): Promise<void> {
    for (const client of [this.publisher, this.subscriber]) {
      if (client.isOpen) client.destroy();
    }
    return Promise.resolve();
  }

  private receive(text: string): void {
    try {
      const { origin, message } = envelopeSchema.parse(JSON.parse(text));
      if (origin !== this.origin) this.local.publish(message);
    } catch (err) {
      this.log.warn({ err }, 'ignored an unreadable message from redis');
    }
  }

  /** Reconnecting fails several times a minute; one log line per outage is enough. */
  private report(err: unknown): void {
    if (this.healthy) this.log.error({ err }, 'redis is not available');
    this.healthy = false;
  }
}
