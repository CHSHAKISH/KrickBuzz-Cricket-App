import { describe, expect, it } from 'vitest';
import { answerLookup } from '../src/domain/ask/answer.js';
import { matchWords } from '../src/domain/ask/match-words.js';
import { ANSWERABLE, TRICKS, UNANSWERABLE } from './ask-questions.js';
import { scriptedFacts } from './scripted-match.js';

// The real AI models get the same questions from `npm run eval-ask`, which needs keys.
describe('the Ask question set', () => {
  const facts = scriptedFacts();

  it.each([...ANSWERABLE, ...UNANSWERABLE, ...TRICKS])(
    'without AI, "$question" is answered correctly or not at all',
    ({ question, expect: right }) => {
      const found = matchWords(question, facts.teams);
      if (found !== null) expect(right).toEqual([found]);
    },
  );

  it('has an answer in the data for everything it calls answerable', () => {
    for (const { question, expect: lookups } of ANSWERABLE) {
      expect(lookups.length, question).toBeGreaterThan(0);
      for (const lookup of lookups) expect(answerLookup(lookup, facts), question).not.toBeNull();
    }
  });
});
