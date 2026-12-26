import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../../application/auth/ports.js';
import { AppError } from '../../application/errors.js';

const argon2Async = promisify(argon2);

interface Cost {
  /** In KiB. */
  memory: number;
  passes: number;
  parallelism: number;
}

/** OWASP's recommended minimum for Argon2id. About 0.7 s on a tenth of a CPU. */
const DEFAULT_COST: Cost = { memory: 19_456, passes: 2, parallelism: 1 };

const SALT_BYTES = 16;
const HASH_BYTES = 32;
const FORMAT = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const encode = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

export class Argon2PasswordHasher implements PasswordHasher {
  private waiting = 0;
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly cost: Cost = DEFAULT_COST,
    private readonly maxWaiting = 60,
  ) {}

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const hash = await this.derive(password, salt, HASH_BYTES, this.cost);
    const { memory, passes, parallelism } = this.cost;
    // The settings travel with the hash, so they can be raised later without breaking old accounts.
    return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${encode(salt)}$${encode(hash)}`;
  }

  async verify(password: string, stored: string): Promise<boolean> {
    const [, memory, passes, parallelism, salt, hash] = FORMAT.exec(stored) ?? [];
    if (!memory || !passes || !parallelism || !salt || !hash) {
      throw new Error('Stored password hash has an unknown format.');
    }
    const expected = Buffer.from(hash, 'base64');
    const actual = await this.derive(password, Buffer.from(salt, 'base64'), expected.length, {
      memory: Number(memory),
      passes: Number(passes),
      parallelism: Number(parallelism),
    });
    return timingSafeEqual(actual, expected);
  }

  /**
   * One at a time: several together would use up the small server's CPU and
   * memory and delay live balls. A full queue is refused instead of growing.
   */
  private async derive(
    password: string,
    salt: Buffer,
    length: number,
    cost: Cost,
  ): Promise<Buffer> {
    if (this.waiting >= this.maxWaiting) {
      throw new AppError('unavailable', 'BUSY', 'Too many people are signing in. Try again soon.');
    }
    this.waiting += 1;
    const result = this.last.then(() =>
      argon2Async('argon2id', {
        // The same password typed on different devices can use different Unicode forms.
        message: password.normalize('NFKC'),
        nonce: salt,
        tagLength: length,
        ...cost,
      }),
    );
    this.last = result.catch(() => undefined);
    try {
      return await result;
    } finally {
      this.waiting -= 1;
    }
  }
}
