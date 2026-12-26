import type { Log } from '../ports.js';
import type { AdminRepository, PasswordHasher } from './ports.js';

/**
 * Makes the configured account the only admin. Server settings are the single
 * way to become an admin; no endpoint can grant the role.
 */
export async function syncAdmin(
  admins: AdminRepository,
  passwords: PasswordHasher,
  log: Log,
  { email, password }: { email: string; password: string },
): Promise<void> {
  const existing = await admins.findByEmail(email);
  const upToDate =
    existing?.user.role === 'admin' && (await passwords.verify(password, existing.passwordHash));
  if (!upToDate) {
    await admins.saveAdmin({
      email,
      name: 'Match Admin',
      passwordHash: await passwords.hash(password),
    });
    log.info({}, 'admin account updated');
  }
  const demoted = await admins.demoteAdminsExcept(email);
  if (demoted > 0) log.warn({ demoted }, 'removed admin role from other accounts');
}
