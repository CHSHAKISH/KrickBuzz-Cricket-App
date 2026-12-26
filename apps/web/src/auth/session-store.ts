import type { AuthResponse, LoginInput, SignupInput, User } from '@krikbuzz/shared';
import { api, ApiError } from '../api/client.js';
import { readStorage, writeStorage } from '../lib/storage.js';

export type Session = AuthResponse;

const KEY = 'krikbuzz.session';
/** Passwords are checked one at a time on a small server, so a rush means a wait. */
const PATIENT_MS = 90_000;

/** Who is logged in on this device. The server decides what they may do. */
export class SessionStore {
  private session: Session | null = read();
  private readonly listeners = new Set<() => void>();

  readonly getSnapshot = (): Session | null => this.session;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Checks a saved login, and follows a login or logout in another tab. */
  start(): void {
    window.addEventListener('storage', ({ key }) => {
      // The key is null when all storage was cleared.
      if (key === KEY || key === null) this.set(read());
    });
    void this.verify();
  }

  async login(input: LoginInput): Promise<void> {
    this.save(await post('/api/auth/login', input));
  }

  async signup(input: SignupInput): Promise<void> {
    this.save(await post('/api/auth/signup', input));
  }

  readonly logout = (): void => {
    this.save(null);
  };

  private async verify(): Promise<void> {
    const { session } = this;
    if (!session) return;
    try {
      const { user } = await api<{ user: User }>('/api/auth/me', { token: session.token });
      if (this.session === session) this.save({ token: session.token, user });
    } catch (error) {
      // Only a clear "no" ends the session. A lost network must not log anyone out.
      if (this.session === session && error instanceof ApiError && error.status === 401) {
        this.save(null);
      }
    }
  }

  private save(session: Session | null): void {
    writeStorage(KEY, session && JSON.stringify(session));
    this.set(session);
  }

  private set(session: Session | null): void {
    this.session = session;
    for (const listener of this.listeners) listener();
  }
}

const post = (path: string, body: object): Promise<AuthResponse> =>
  api(path, { method: 'POST', body, timeoutMs: PATIENT_MS });

function read(): Session | null {
  try {
    const saved = JSON.parse(readStorage(KEY) ?? 'null') as Partial<Session> | null;
    return typeof saved?.token === 'string' && typeof saved.user?.name === 'string'
      ? (saved as Session)
      : null;
  } catch {
    return null;
  }
}
