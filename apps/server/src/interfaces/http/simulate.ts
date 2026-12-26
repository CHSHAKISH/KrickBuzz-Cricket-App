import { matchIdSchema, simulateSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { AuthService } from '../../application/auth/auth-service.js';
import type { SimulateBalls } from '../../application/simulate-balls.js';
import { requireRole, requireUser } from './authenticate.js';
import { validate } from './validate.js';

export function simulateRouter(auth: AuthService, simulate: SimulateBalls): Router {
  const router = Router();
  router.post(
    '/matches/:id/simulate',
    requireUser(auth),
    requireRole('admin'),
    async (req, res) => {
      const matchId = validate(matchIdSchema, req.params.id, 'id');
      const { balls } = validate(simulateSchema, req.body ?? {});
      res.json({ balls: await simulate.run(matchId, balls) });
    },
  );
  return router;
}
