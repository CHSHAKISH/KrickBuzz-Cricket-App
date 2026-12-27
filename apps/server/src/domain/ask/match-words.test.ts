import { describe, expect, it } from 'vitest';
import { scriptedFacts } from '../../../test/scripted-match.js';
import { lookup, type Lookup } from './lookup.js';
import { matchWords } from './match-words.js';

const { teams } = scriptedFacts();

describe('matchWords', () => {
  it.each<[string, Lookup]>([
    ['Who is the top scorer?', lookup('top_scorer')],
    ['top scorer', lookup('top_scorer')],
    ['Who has the most wickets', lookup('best_bowler')],
    ["What's the score?", lookup('score')],
    ['What is the current run rate?', lookup('run_rate')],
    ['How many runs are needed?', lookup('chase')],
    ['Who is winning?', lookup('match_state')],
    ['Who is batting now?', lookup('at_crease')],
    ['How many runs has Tideman scored?', lookup('player', { player: 'Aarav Tideman' })],
    ['How many wickets has Farhan Talonji taken?', lookup('player', { player: 'Farhan Talonji' })],
    ['Top scorer for the Falcons', lookup('top_scorer', { team: 'Desert Falcons' })],
    ['Score in the first innings', lookup('score', { innings: 1 })],
    ['How many runs in over 5?', lookup('over', { over: 5 })],
    ['How many runs came in the last over?', lookup('last_over')],
  ])('understands "%s"', (question, expected) => {
    expect(matchWords(question, teams)).toEqual(expected);
  });

  it.each([
    'Who is the top scorer of the World Cup?',
    'Will the top scorer be out soon?',
    'Tideman or Saltwala?',
    'Comets or Falcons score?',
    'over 5 and the top scorer',
    '',
    '???',
  ])('gives up on "%s"', (question) => {
    expect(matchWords(question, teams)).toBeNull();
  });
});
