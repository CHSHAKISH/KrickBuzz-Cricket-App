import type { AuthResponse, LoginInput, SignupInput, User } from '@krikbuzz/shared';
import { judge } from '../../domain/moderation/judge.js';
import { AppError } from '../errors.js';
import type { Account, PasswordHasher, TokenService, UserRepository } from './ports.js';

export class AuthService {
  /** Checked when the email is unknown, so both failures take the same time. */
  private decoyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async signup({ email, password, name }: SignupInput): Promise<AuthResponse> {
    // Everyone sees the name in the chat and on the leaderboard.
    if (judge(name) === 'blocked') {
      throw new AppError('rejected_content', 'NAME_BLOCKED', 'Please choose a different name.');
    }
    const passwordHash = await this.passwords.hash(password);
    const account = await this.users.createFan({ email, name, passwordHash });
    if (!account) {
      throw new AppError('conflict', 'EMAIL_TAKEN', 'An account with this email already exists.');
    }
    return this.signIn(account);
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
    return this.signIn(found);
  }

  /**
   * Loads the account on every request, so a removed account, a new password or
   * a changed role takes effect at once instead of when the token expires.
   */
  async authenticate(token: string): Promise<User> {
    const session = await this.tokens.verify(token);
    const account = session && (await this.users.findById(session.userId));
    if (account?.sessionVersion !== session?.version || !account) {
      throw new AppError('unauthenticated', 'INVALID_TOKEN', 'Please log in again.');
    }
    return account.user;
  }

  private async signIn({ user, sessionVersion }: Account): Promise<AuthResponse> {
    return { token: await this.tokens.issue({ userId: user.id, version: sessionVersion }), user };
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
