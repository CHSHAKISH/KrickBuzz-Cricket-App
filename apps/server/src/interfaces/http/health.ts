import { Router } from 'express';

/**
 * Liveness only: "is this process able to answer?".
 * It deliberately skips the database so that a brief outage there
 * does not make the host restart a healthy server.
 */
export function healthRouter(): Router {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });
  return router;
}
