import type { User } from '@krikbuzz/shared';

export interface Account {
  user: User;
  passwordHash: string;
  /** Tokens issued for an older version are no longer accepted. */
  sessionVersion: number;
}

export interface NewAccount {
  email: string;
  name: string;
  passwordHash: string;
}

export interface UserRepository {
  /** Creates a fan. Returns null if the email is already registered. */
  createFan(input: NewAccount): Promise<Account | null>;
  findByEmail(email: string): Promise<Account | null>;
  findById(id: string): Promise<Account | null>;
}

export interface AdminRepository {
  findByEmail(email: string): Promise<Account | null>;
  /** Creates the admin, or takes over an existing account and cancels its tokens. */
  saveAdmin(input: NewAccount): Promise<void>;
  /** Turns every other admin into a fan. */
  demoteAdminsExcept(email: string): Promise<number>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface Session {
  userId: string;
  version: number;
}

export interface TokenService {
  issue(session: Session): Promise<string>;
  /** Returns null if the token is forged, malformed or expired. */
  verify(token: string): Promise<Session | null>;
}
