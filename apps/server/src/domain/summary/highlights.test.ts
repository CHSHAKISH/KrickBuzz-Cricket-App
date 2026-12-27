import { describe, expect, it } from 'vitest';
import { scriptedFacts } from '../../../test/scripted-match.js';
import { factsAbout, overview } from './highlights.js';

const { innings, balls } = scriptedFacts();
const [first, second] = innings;
if (!first || !second) throw new Error('The script has two innings.');

describe('factsAbout', () => {
  it('finds what matters, with numbers worked out by hand', () => {
    const facts = factsAbout(
      first,
      balls.filter((ball) => ball.innings === 1),
    );
    expect(facts.map(({ id, detail }) => [id, detail])).toEqual([
      [
        'top_scorer',
        'Kiran Saltwala made the highest score of the innings: 17 runs from 7 balls, with 2 fours and 1 six.',
      ],
      ['best_bowler', 'Farhan Talonji had the best figures: 6 wickets for 14 runs in 2 overs.'],
      ['best_partnership', 'The biggest partnership brought 19 runs, for wicket number 1.'],
      ['best_over', 'The batters took 14 runs from over 1, bowled by Farhan Talonji.'],
      // 3 × 4 + 2 × 6
      ['boundaries', 'Coastal Comets hit 3 fours and 2 sixes: 24 of their 33 runs.'],
      ['extras', 'Coastal Comets received 2 extra runs.'],
    ]);
  });
});

describe('overview', () => {
  it('tells the story of either innings', () => {
    expect(overview(first, null)).toBe(
      'Coastal Comets were all out for 33 in 3.5 overs. Desert Falcons need 34 runs in 20 overs to win.',
    );
    expect(overview(second, 'Desert Falcons won by 9 wickets')).toBe(
      'Desert Falcons made 17/1 in 1.5 overs. Desert Falcons won by 9 wickets.',
    );
  });
});
