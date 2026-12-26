import { loginSchema, signupSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { AuthService } from '../../application/auth/auth-service.js';
import { currentUser, requireUser } from './authenticate.js';
import { validate } from './validate.js';

export function authRouter(auth: AuthService): Router {
  const router = Router();

  router.use('/auth', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.post('/auth/signup', async (req, res) => {
    // The schema keeps only email, password and name, so a `role` in the body is ignored.
    res.status(201).json(await auth.signup(validate(signupSchema, req.body)));
  });
  router.post('/auth/login', async (req, res) => {
    res.json(await auth.login(validate(loginSchema, req.body)));
  });
  router.get('/auth/me', requireUser(auth), (_req, res) => {
    res.json({ user: currentUser(res) });
  });
  return router;
}
