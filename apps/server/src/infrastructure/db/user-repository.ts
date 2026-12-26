import type { Role } from '@krikbuzz/shared';
import type {
  Account,
  AdminRepository,
  NewAccount,
  UserRepository,
} from '../../application/auth/ports.js';
import type { Pool } from './pool.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  password_hash: string;
  session_version: number;
}

const COLUMNS = 'id, email, name, role, password_hash, session_version';

const toAccount = (row: UserRow | undefined): Account | null =>
  row
    ? {
        user: { id: row.id, email: row.email, name: row.name, role: row.role },
        passwordHash: row.password_hash,
        sessionVersion: row.session_version,
      }
    : null;

export class PostgresUserRepository implements UserRepository, AdminRepository {
  constructor(private readonly pool: Pool) {}

  async createFan({ email, name, passwordHash }: NewAccount): Promise<Account | null> {
    const { rows } = await this.pool.query<UserRow>(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, 'fan')
       ON CONFLICT (email) DO NOTHING
       RETURNING ${COLUMNS}`,
      [email, name, passwordHash],
    );
    return toAccount(rows[0]);
  }

  async findByEmail(email: string): Promise<Account | null> {
    const { rows } = await this.pool.query<UserRow>(
      `SELECT ${COLUMNS} FROM users WHERE email = $1`,
      [email],
    );
    return toAccount(rows[0]);
  }

  async findById(id: string): Promise<Account | null> {
    const { rows } = await this.pool.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [
      id,
    ]);
    return toAccount(rows[0]);
  }

  async saveAdmin({ email, name, passwordHash }: NewAccount): Promise<void> {
    await this.pool.query(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = 'admin',
             session_version = users.session_version + 1`,
      [email, name, passwordHash],
    );
  }

  async demoteAdminsExcept(email: string): Promise<number> {
    const { rowCount } = await this.pool.query(
      `UPDATE users SET role = 'fan', session_version = session_version + 1
       WHERE role = 'admin' AND email <> $1`,
      [email],
    );
    return rowCount ?? 0;
  }
}
