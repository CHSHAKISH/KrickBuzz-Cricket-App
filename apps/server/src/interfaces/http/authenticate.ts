import type { Role, User } from '@krikbuzz/shared';
import type { RequestHandler, Response } from 'express';
import type { AuthService } from '../../application/auth/auth-service.js';
import { AppError } from '../../application/errors.js';

const users = new WeakMap<Response, User>();

/** Rejects the request unless it carries a valid `Authorization: Bearer <token>` header. */
export function requireUser(auth: Pick<AuthService, 'authenticate'>): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([\w.-]+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) {
      throw new AppError('unauthenticated', 'LOGIN_REQUIRED', 'Please log in first.');
    }
    users.set(res, await auth.authenticate(token));
    next();
  };
}

/** Must follow `requireUser`. */
export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    if (currentUser(res).role !== role) {
      throw new AppError('forbidden', 'FORBIDDEN', 'You are not allowed to do this.');
    }
    next();
  };
}

/** The logged-in user. Only valid after `requireUser`; anything else is a coding mistake. */
export function currentUser(res: Response): User {
  const user = users.get(res);
  if (!user) throw new Error('currentUser was used on a route without requireUser.');
  return user;
}
