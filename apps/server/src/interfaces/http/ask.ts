import { askSchema, matchIdSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { AskMatch } from '../../application/ask-match.js';
import type { RateLimiter } from '../../application/rate-limiter.js';
import { groupAddress } from '../client-address.js';
import { validate } from './validate.js';

/** Open to everyone, like the score itself. */
export function askRouter(ask: AskMatch, perAddress: RateLimiter): Router {
  const router = Router();
  router.post('/matches/:id/ask', async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    const { question } = validate(askSchema, req.body ?? {});
    perAddress.take(groupAddress(req.ip));
    res.json(await ask.answer(matchId, question));
  });
  return router;
}
