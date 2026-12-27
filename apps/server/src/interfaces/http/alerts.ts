import {
  alertStopSchema,
  alertSubscriptionSchema,
  matchIdSchema,
  type AlertKey,
} from '@krikbuzz/shared';
import { Router } from 'express';
import type { RateLimiter } from '../../application/rate-limiter.js';
import type { WicketAlerts } from '../../application/wicket-alerts.js';
import { groupAddress } from '../client-address.js';
import { validate } from './validate.js';

/** Open to everyone: alerts belong to a phone, not to an account. */
export function alertsRouter(alerts: WicketAlerts, perAddress: RateLimiter): Router {
  const router = Router();
  router.get('/alerts/key', (_req, res) => {
    const key: AlertKey = { publicKey: alerts.publicKey };
    res.json(key);
  });
  router.post('/matches/:id/alerts', async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    const phone = validate(alertSubscriptionSchema, req.body ?? {});
    perAddress.take(groupAddress(req.ip));
    res.status(201).json(await alerts.turnOn(matchId, phone));
  });
  router.delete('/matches/:id/alerts', async (req, res) => {
    validate(matchIdSchema, req.params.id, 'id');
    const { endpoint } = validate(alertStopSchema, req.body ?? {});
    perAddress.take(groupAddress(req.ip));
    await alerts.turnOff(endpoint);
    res.json({});
  });
  return router;
}
