import { matchIdSchema, sinceSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { MatchQueries } from '../../application/match-queries.js';
import { validate } from './validate.js';

export function matchesRouter(queries: MatchQueries): Router {
  const router = Router();

  // Scores change every few seconds, so an old copy must never be reused unchecked.
  router.use('/matches', (_req, res, next) => {
    res.set('Cache-Control', 'no-cache');
    next();
  });
  router.get('/matches', async (_req, res) => {
    res.json({ matches: await queries.list() });
  });
  router.get('/matches/:id', async (req, res) => {
    res.json(await queries.get(validate(matchIdSchema, req.params.id, 'id')));
  });
  router.get('/matches/:id/balls', async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    const since = validate(sinceSchema, req.query.since, 'since');
    res.json(await queries.ballsSince(matchId, since));
  });
  router.get('/matches/:id/current', async (req, res) => {
    res.json(await queries.currentRun(validate(matchIdSchema, req.params.id, 'id')));
  });
  router.get('/matches/:id/scorecard', async (req, res) => {
    res.json(await queries.scorecard(validate(matchIdSchema, req.params.id, 'id')));
  });
  return router;
}
