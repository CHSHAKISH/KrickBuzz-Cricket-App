/**
 * Asks the real AI models every question of the test set and compares each answer with
 * the right one: npm run eval-ask
 */
import { AskMatch } from '../src/application/ask-match.js';
import { answerLookup } from '../src/domain/ask/answer.js';
import { ANSWERABLE, TRICKS, UNANSWERABLE } from '../test/ask-questions.js';
import { scriptedFacts, scriptedQueries } from '../test/scripted-match.js';
import { shareCases } from './share-cases.js';

const facts = scriptedFacts();
const queries = scriptedQueries();

await shareCases(
  'ask',
  [...ANSWERABLE, ...UNANSWERABLE, ...TRICKS],
  ({ question }) => question,
  async (ai, log, { question, expect }) => {
    const { answer, answered } = await new AskMatch(ai, queries, log).answer('demo', question);
    const right =
      expect.length === 0
        ? !answered
        : expect.every((lookup) => answer.includes(answerLookup(lookup, facts) ?? '?'));
    return right ? null : answer;
  },
);
