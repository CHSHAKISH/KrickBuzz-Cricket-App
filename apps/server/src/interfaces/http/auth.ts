import { loginSchema, signupSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { AuthService } from '../../application/auth/auth-service.js';
import type { RateLimiter } from '../../application/rate-limiter.js';
import { currentUser, requireUser } from './authenticate.js';
import { groupAddress } from '../client-address.js';
import { validate } from './validate.js';

export interface AuthLimits {
  /** Sign-ups and logins from one address. Generous, because a whole office can share one. */
  perAddress: RateLimiter;
  /** Failed logins to one account from one address. */
  failedLogins: RateLimiter;
}

export function authRouter(auth: AuthService, limits: AuthLimits): Router {
  const router = Router();

  router.use('/auth', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.post('/auth/signup', async (req, res) => {
    // The schema keeps only email, password and name, so a `role` in the body is ignored.
    const input = validate(signupSchema, req.body);
    limits.perAddress.take(groupAddress(req.ip));
    res.status(201).json(await auth.signup(input));
  });
  router.post('/auth/login', async (req, res) => {
    const input = validate(loginSchema, req.body);
    const address = groupAddress(req.ip);
    const account = `${address} ${input.email}`;
    limits.perAddress.take(address);
    // Counted before checking, so many simultaneous guesses cannot slip through together.
    limits.failedLogins.take(account);
    const response = await auth.login(input);
    limits.failedLogins.refund(account);
    res.json(response);
  });
  router.get('/auth/me', requireUser(auth), (_req, res) => {
    res.json({ user: currentUser(res) });
  });
  return router;
}
