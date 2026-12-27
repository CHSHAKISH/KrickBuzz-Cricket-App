import { chatSchema, matchIdSchema } from '@krikbuzz/shared';
import { Router } from 'express';
import type { AuthService } from '../../application/auth/auth-service.js';
import type { Chat } from '../../application/chat.js';
import { currentUser, requireUser } from './authenticate.js';
import { validate } from './validate.js';

export function chatRouter(auth: Pick<AuthService, 'authenticate'>, chat: Chat): Router {
  const router = Router();
  router.post('/matches/:id/chat', requireUser(auth), async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    const { text } = validate(chatSchema, req.body ?? {});
    res.status(201).json({ message: await chat.send(matchId, currentUser(res), text) });
  });
  router.get('/matches/:id/chat', async (req, res) => {
    const matchId = validate(matchIdSchema, req.params.id, 'id');
    res.set('Cache-Control', 'no-cache');
    res.json({ messages: await chat.history(matchId) });
  });
  return router;
}
