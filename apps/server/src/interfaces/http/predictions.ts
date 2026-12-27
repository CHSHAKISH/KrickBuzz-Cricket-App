import { leaderboardScopeSchema, matchIdSchema, predictSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { AuthService } from '../../application/auth/auth-service.js';
import type { Predictions } from '../../application/predictions.js';
import type { RateLimiter } from '../../application/rate-limiter.js';
import { currentUser, requireUser } from './authenticate.js';
import { validate } from './validate.js';

export function predictionsRouter(
  auth: Pick<AuthService, 'authenticate'>,
  predictions: Predictions,
  perFan: RateLimiter,
): Router {
  const router = Router();

  router.post('/matches/:id/predictions', requireUser(auth), async (req, res) => {
    const { id: userId } = currentUser(res);
    perFan.take(userId);
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    const input = validate(predictSchema, req.body ?? {});
    res.status(201).json({ prediction: await predictions.place(matchId, userId, input) });
  });

  router.get('/matches/:id/predictions', requireUser(auth), async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    res.set('Cache-Control', 'private, no-cache');
    res.json(await predictions.mine(matchId, currentUser(res).id));
  });

  router.get('/matches/:id/leaderboard', async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    const scope = validate(leaderboardScopeSchema, req.query.scope, 'scope');
    res.json(await predictions.leaderboard(matchId, scope));
  });
  return router;
}
