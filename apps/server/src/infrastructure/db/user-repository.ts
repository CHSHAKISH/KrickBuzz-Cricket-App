import type { User } from '@krikbuzz/shared';
import type { UserRepository, UserWithPassword } from '../../application/auth/ports.js';
import type { Pool } from './pool.js';

export class PostgresUserRepository implements UserRepository {
  constructor(private readonly pool: Pool) {}

  async createFan(input: {
    email: string;
    name: string;
    passwordHash: string;
  }): Promise<User | null> {
    const { rows } = await this.pool.query<User>(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, 'fan')
       ON CONFLICT (email) DO NOTHING
       RETURNING id, email, name, role`,
      [input.email, input.name, input.passwordHash],
    );
    return rows[0] ?? null;
  }

  async findByEmail(email: string): Promise<UserWithPassword | null> {
    const { rows } = await this.pool.query<User & { password_hash: string }>(
      'SELECT id, email, name, role, password_hash FROM users WHERE email = $1',
      [email],
    );
    if (!rows[0]) return null;
    const { password_hash: passwordHash, ...user } = rows[0];
    return { user, passwordHash };
  }

  async findById(id: string): Promise<User | null> {
    const { rows } = await this.pool.query<User>(
      'SELECT id, email, name, role FROM users WHERE id = $1',
      [id],
    );
    return rows[0] ?? null;
  }
}
