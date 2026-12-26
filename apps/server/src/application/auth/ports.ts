import type { User } from '@krikbuzz/shared';

export interface UserWithPassword {
  user: User;
  passwordHash: string;
}

export interface UserRepository {
  /** Creates a fan. Returns null if the email is already registered. */
  createFan(input: { email: string; name: string; passwordHash: string }): Promise<User | null>;
  findByEmail(email: string): Promise<UserWithPassword | null>;
  findById(id: string): Promise<User | null>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  issue(userId: string): Promise<string>;
  /** Returns the user id, or null if the token is forged, malformed or expired. */
  verify(token: string): Promise<string | null>;
}
