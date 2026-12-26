import type { LiveMessage } from '@krikbuzz/shared';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline' | 'paused';

export interface LiveConnectionOptions {
  /** The address to connect to now; it contains the last ball we have. */
  url: () => string;
  onMessage: (message: LiveMessage) => void;
  onStatus: (status: ConnectionStatus) => void;
}

/** A ball comes every 2.3 seconds, so a silent line this long is a dead one. */
const SILENCE_MS = 8_000;
const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 15_000;
/** A tab nobody looks at stops using data after this long. */
const PAUSE_WHEN_HIDDEN_MS = 60_000;

/** Keeps one WebSocket alive: it notices a dead line, waits, and connects again. */
export class LiveConnection {
  private socket: WebSocket | undefined;
  private retry: number | undefined;
  private silence: number | undefined;
  private hidden: number | undefined;
  private failures = 0;
  private running = false;
  private everLive = false;

  constructor(private readonly options: LiveConnectionOptions) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    window.addEventListener('online', this.wake);
    window.addEventListener('offline', this.lost);
    document.addEventListener('visibilitychange', this.visibility);
    this.connect();
  }

  stop(): void {
    this.running = false;
    window.removeEventListener('online', this.wake);
    window.removeEventListener('offline', this.lost);
    document.removeEventListener('visibilitychange', this.visibility);
    clearTimeout(this.hidden);
    this.drop();
  }

  private connect(): void {
    this.drop();
    this.options.onStatus(this.everLive || this.failures > 0 ? 'reconnecting' : 'connecting');
    const socket = new WebSocket(this.options.url());
    this.socket = socket;
    this.watchForSilence();
    socket.addEventListener('message', ({ data }) => {
      if (socket !== this.socket) return;
      const message = parse(data);
      if (!message) return;
      this.watchForSilence();
      this.failures = 0;
      this.everLive = true;
      this.options.onStatus('live');
      this.options.onMessage(message);
    });
    socket.addEventListener('close', () => {
      if (socket === this.socket) this.reconnectLater();
    });
  }

  private reconnectLater(): void {
    this.drop();
    const longest = Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** this.failures);
    this.failures += 1;
    this.options.onStatus(navigator.onLine ? 'reconnecting' : 'offline');
    // Random, so that all fans do not return in the same instant after a restart.
    this.retry = window.setTimeout(
      () => {
        this.connect();
      },
      longest * (0.2 + 0.8 * Math.random()),
    );
  }

  /** Forgets the current socket, so nothing it does later can matter. */
  private drop(): void {
    clearTimeout(this.retry);
    clearTimeout(this.silence);
    const { socket } = this;
    this.socket = undefined;
    socket?.close();
  }

  private watchForSilence(): void {
    clearTimeout(this.silence);
    this.silence = window.setTimeout(() => {
      this.reconnectLater();
    }, SILENCE_MS);
  }

  private readonly wake = () => {
    this.failures = 0;
    this.connect();
  };

  private readonly lost = () => {
    this.drop();
    // The `online` event connects again. The retry is for browsers that forget to send it.
    this.reconnectLater();
  };

  private readonly visibility = () => {
    clearTimeout(this.hidden);
    if (document.visibilityState === 'hidden') {
      this.hidden = window.setTimeout(() => {
        this.drop();
        this.options.onStatus('paused');
      }, PAUSE_WHEN_HIDDEN_MS);
    } else if (this.socket?.readyState !== WebSocket.OPEN) {
      this.wake();
    }
  };
}

function parse(data: unknown): LiveMessage | null {
  try {
    const message = JSON.parse(String(data)) as { type?: unknown } | null;
    return typeof message?.type === 'string' ? (message as LiveMessage) : null;
  } catch {
    return null;
  }
}
