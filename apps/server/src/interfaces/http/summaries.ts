import { matchIdSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { Summaries } from '../../application/summaries.js';
import { validate } from './validate.js';

export function summariesRouter(summaries: Summaries): Router {
  const router = Router();
  router.get('/matches/:id/summaries', async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    res.set('Cache-Control', 'no-cache');
    res.json({ summaries: await summaries.list(matchId) });
  });
  return router;
}
