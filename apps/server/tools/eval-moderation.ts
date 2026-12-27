/**
 * Gives the real AI models the chat messages that the word lists cannot settle, and
 * compares the verdicts with ours: npm run eval-moderation
 */
import { Moderator } from '../src/application/moderator.js';
import { judge } from '../src/domain/moderation/judge.js';
import { FINE, HIDDEN_ABUSE } from '../test/moderation-messages.js';
import { shareCases } from './share-cases.js';

await shareCases(
  'moderation',
  [...HIDDEN_ABUSE, ...FINE].filter(({ text }) => ['doubtful', 'unknown'].includes(judge(text))),
  ({ text, allowed }) => `${allowed ? 'allow' : 'block'}: ${text}`,
  async (ai, log, { text, allowed }) => {
    const verdict = await new Moderator(ai, log).allows(text);
    return verdict === allowed ? null : `${verdict ? 'allowed' : 'blocked'} it`;
  },
);
