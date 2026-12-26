import type { AuthResponse, LoginInput, SignupInput, User } from '@krikbuzz/shared';
import { AppError } from '../errors.js';
import type { PasswordHasher, TokenService, UserRepository } from './ports.js';

export class AuthService {
  /** Checked when the email is unknown, so both failures take the same time. */
  private decoyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async signup({ email, password, name }: SignupInput): Promise<AuthResponse> {
    const passwordHash = await this.passwords.hash(password);
    const user = await this.users.createFan({ email, name, passwordHash });
    if (!user) {
      throw new AppError('conflict', 'EMAIL_TAKEN', 'An account with this email already exists.');
    }
    return this.signIn(user);
  }

  async login({ email, password }: LoginInput): Promise<AuthResponse> {
    const found = await this.users.findByEmail(email);
    const hash = found?.passwordHash ?? (await this.getDecoyHash());
    const correct = await this.passwords.verify(password, hash);
    if (!found || !correct) {
      // One message for both cases, so nobody can use login to discover who has an account.
      throw new AppError(
        'unauthenticated',
        'INVALID_CREDENTIALS',
        'The email or password is not correct.',
      );
    }
    return this.signIn(found.user);
  }

  /**
   * Loads the user on every request, so a removed account or a changed role
   * takes effect at once instead of when the token expires.
   */
  async authenticate(token: string): Promise<User> {
    const userId = await this.tokens.verify(token);
    const user = userId === null ? null : await this.users.findById(userId);
    if (!user) {
      throw new AppError('unauthenticated', 'INVALID_TOKEN', 'Please log in again.');
    }
    return user;
  }

  private async signIn(user: User): Promise<AuthResponse> {
    return { token: await this.tokens.issue(user.id), user };
  }

  private getDecoyHash(): Promise<string> {
    this.decoyHash ??= this.passwords
      .hash('no account has this password')
      .catch((error: unknown) => {
        this.decoyHash = undefined;
        throw error;
      });
    return this.decoyHash;
  }
}
