import { describe, expect, it } from 'vitest';
import { playScript, SCRIPT, scriptedFacts } from '../../../test/scripted-match.js';
import { answerLookup } from './answer.js';
import { lookup, LOOKUPS, type Lookup, type LookupName } from './lookup.js';

const balls = playScript();
/** 17/1 after 1.5 overs, chasing 34. */
const live = scriptedFacts(balls);
/** The first innings only: 14/0 after one over. */
const firstOver = scriptedFacts(balls.slice(0, 6));
const finished = scriptedFacts(playScript([SCRIPT[0], [['Neel Harbourne', '6 6 6 6 6 6']]]));

const ask = (name: LookupName, change: Partial<Lookup> = {}, facts = live) =>
  answerLookup(lookup(name, change), facts);

describe('answerLookup', () => {
  // Every number below was worked out by hand from the script.
  it.each<[LookupName, Partial<Lookup>, string]>([
    ['score', {}, 'Desert Falcons are 17/1 after 1.5 of 20 overs.'],
    ['score', { innings: 1 }, 'Coastal Comets finished on 33/10 in 3.5 overs.'],
    ['score', { team: 'comets' }, 'Coastal Comets finished on 33/10 in 3.5 overs.'],
    ['top_scorer', {}, 'Kiran Saltwala is the top scorer in this match with 17 runs from 7 balls.'],
    [
      'top_scorer',
      { team: 'Desert Falcons' },
      'Arjun Mirajkar is the top scorer for Desert Falcons with 11 runs from 6 balls.',
    ],
    [
      'best_bowler',
      {},
      'Best bowling in this match: Farhan Talonji (6 wickets for 14 runs in 2 overs).',
    ],
    [
      'best_bowler',
      { team: 'Coastal Comets' },
      'Best bowling for Coastal Comets: Tarun Wavekar (1 wicket for 4 runs in 0.5 overs).',
    ],
    [
      'most_sixes',
      {},
      'Kiran Saltwala, Devan Marlow and Arjun Mirajkar have hit the most sixes in this match: 1 each.',
    ],
    ['most_fours', {}, 'Kiran Saltwala has hit the most fours in this match: 2.'],
    [
      'chase',
      {},
      'Desert Falcons need 17 runs from 109 balls to reach the target of 34. That is 0.94 runs an over.',
    ],
    [
      'run_rate',
      {},
      'Desert Falcons are scoring at 9.27 runs an over. Desert Falcons are 17/1 after 1.5 of 20 overs.',
    ],
    [
      'player',
      { player: 'Arjun Mirajkar' },
      'Arjun Mirajkar has 11 runs from 6 balls, with 1 four and 1 six, strike rate 183.33: bowled by Tarun Wavekar.',
    ],
    [
      'player',
      { player: 'talonji' },
      'Farhan Talonji has not batted yet. With the ball: 6 wickets for 14 runs in 2 overs, economy 7.',
    ],
    [
      'at_crease',
      {},
      'Zain Sandhurst (2 from 4 balls) is on strike, with Kabir Dunesh (2 from 2 balls) at the other end. Tarun Wavekar is bowling.',
    ],
    [
      'partnership',
      {},
      'Zain Sandhurst and Kabir Dunesh have added 5 runs together, extras included, from 4 legal balls.',
    ],
    [
      'last_wicket',
      {},
      'The last wicket was Arjun Mirajkar for 11 runs, bowled by Tarun Wavekar. Desert Falcons were 12/1 after 1.1 overs.',
    ],
    ['wickets', {}, 'Desert Falcons have lost 1 wicket: Arjun Mirajkar at 12/1.'],
    ['boundaries', { innings: 1 }, 'Boundaries in the first innings: 3 fours and 2 sixes.'],
    [
      'extras',
      { innings: 1 },
      'Coastal Comets have received 2 extra runs: 1 from wides and 1 from leg byes.',
    ],
    [
      'over',
      { innings: 1, over: 2 },
      'Over 2, bowled by Manav Sirocco, brought 11 runs and 1 wicket. That is with Coastal Comets batting.',
    ],
    ['over', { over: 7 }, 'Over 7 has not been bowled yet with Desert Falcons batting.'],
    ['over', { over: 21 }, 'An innings has only 20 overs.'],
    ['this_over', {}, 'Over 2, bowled by Tarun Wavekar, has brought 5 runs and 1 wicket so far.'],
    ['last_over', {}, 'Over 1, bowled by Neel Harbourne, brought 12 runs and 0 wickets.'],
    [
      'best_over',
      {},
      'Most runs in one over in this match: 14, in over 1 of Coastal Comets, bowled by Farhan Talonji.',
    ],
    [
      'last_ball',
      {},
      'The last ball, from Tarun Wavekar to Zain Sandhurst: 0 runs. Desert Falcons are 17/1 after 1.5 of 20 overs.',
    ],
    ['teams', {}, 'Coastal Comets are playing Desert Falcons. Coastal Comets batted first.'],
    ['best_strike_rate', {}, 'Nobody has faced 10 balls yet in this match.'],
    [
      'best_economy',
      { innings: 1 },
      'Best economy in the first innings, for bowlers with at least 1 over: Farhan Talonji with 7 runs an over in 2 overs.',
    ],
  ])('%s %o', (name, change, expected) => {
    expect(ask(name, change)).toBe(expected);
  });

  it('does not speak of a target or a second innings before there is one', () => {
    expect(ask('chase', {}, firstOver)).toMatch(/^There is no target yet/);
    expect(ask('score', { innings: 2 }, firstOver)).toMatch(/^The second innings has not started/);
    expect(ask('top_scorer', { team: 'Desert Falcons' }, firstOver)).toBe(
      'Desert Falcons have not batted yet.',
    );
    expect(ask('last_wicket', {}, firstOver)).toMatch(/^No wicket has fallen yet/);
    expect(ask('best_bowler', {}, firstOver)).toMatch(/^No bowler has taken a wicket yet/);
    expect(ask('at_crease', {}, firstOver)).toContain('no bowler is on yet');
  });

  it('knows how a finished match ended', () => {
    expect(ask('match_state', {}, finished)).toMatch(/^Desert Falcons won by 10 wickets\./);
    expect(ask('chase', {}, finished)).toBe('Desert Falcons won by 10 wickets. The target was 34.');
    expect(ask('at_crease', {}, finished)).toMatch(/^Nobody is batting right now/);
    expect(ask('player', { player: 'Dhruv Cactuswala' }, finished)).toBe(
      'Dhruv Cactuswala did not bat.',
    );
  });

  it('has no answer for a player or team that is not in this match', () => {
    expect(ask('player', { player: 'Virat Kohli' })).toBeNull();
    expect(ask('player')).toBeNull();
    expect(ask('score', { team: 'India' })).toBeNull();
  });

  it('says so when no ball has been bowled', () => {
    const empty = scriptedFacts([]);
    for (const name of Object.keys(LOOKUPS) as LookupName[]) {
      if (name === 'teams') continue;
      expect(ask(name, { player: 'Kabir Dunesh', over: 1 }, empty)).toMatch(/^No ball/);
    }
  });

  it('answers everything after every ball without a broken value', () => {
    const wrong = /undefined|null|NaN|Infinity|-\d|\b1 \w+(runs|balls|wickets|overs)\b/;
    for (let count = 1; count <= balls.length; count += 1) {
      const facts = scriptedFacts(balls.slice(0, count));
      for (const name of Object.keys(LOOKUPS) as LookupName[]) {
        const answer = ask(name, { player: 'Kabir Dunesh', over: 1 }, facts);
        expect(answer, `${name} after ball ${count}`).not.toBeNull();
        expect(answer, `${name} after ball ${count}`).not.toMatch(wrong);
      }
    }
  });
});
