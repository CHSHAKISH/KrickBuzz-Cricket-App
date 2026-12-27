import type { DismissalKind, ExtraKind } from '@krikbuzz/shared';
import {
  applyDelivery,
  openInnings,
  type Delivery,
  type InningsState,
} from '@krikbuzz/shared/cricket';
import { factsOf } from '../src/application/match-facts.js';
import type { MatchQueries } from '../src/application/match-queries.js';
import { toBallMessage } from '../src/application/messages.js';
import type { NewBall } from '../src/application/ports.js';
import { lineupsFor } from '../src/application/replay.js';

/**
 * Coastal Comets are all out for 33, then Desert Falcons reach 17/1 in 1.5 overs. It is
 * short enough to add up by hand, so tests compare answers with numbers worked out on paper.
 * A number is runs off the bat, `w` a wide, `n` a no-ball, `b1` a bye, `l1` a leg bye,
 * `B` bowled, `C` caught and `R` run out.
 */
export const SCRIPT = [
  [
    ['Farhan Talonji', '1 4 0 6 2 1'],
    ['Manav Sirocco', '4 w B 0 l1 4 1'],
    ['Farhan Talonji', 'C C C C C C'],
    ['Rehan Quillari', '6 2 R B B'],
  ],
  [
    ['Neel Harbourne', '1 0 4 6 0 1'],
    ['Tarun Wavekar', 'B 2 n b1 1 0'],
  ],
] as const;

type Script = readonly (readonly (readonly [bowler: string, balls: string])[])[];

const EXTRAS: Record<string, ExtraKind> = { w: 'wide', n: 'no_ball', b: 'bye', l: 'leg_bye' };
const OUT: Record<string, DismissalKind> = { B: 'bowled', C: 'caught', R: 'run_out' };

function delivery(code: string, catcher: string): Delivery {
  const [letter = ''] = code;
  const extra = EXTRAS[letter];
  const out = OUT[letter];
  return {
    batRuns: extra || out ? 0 : Number(code),
    extra: extra ? { kind: extra, runs: Number(code.slice(1) || 1) } : null,
    wicket: out ? { kind: out, end: 'striker', fielder: out === 'bowled' ? null : catcher } : null,
  };
}

export function playScript(script: Script = SCRIPT): NewBall[] {
  const lineups = lineupsFor(1);
  const balls: NewBall[] = [];
  let first: InningsState | undefined;
  for (const overs of script) {
    let state = openInnings(lineups, first);
    const catcher = (first ? lineups[0] : lineups[1]).players[3] ?? '';
    for (const [bowler, codes] of overs) {
      for (const code of codes.split(' ')) {
        const { striker, nonStriker } = state;
        const played = delivery(code, catcher);
        const { state: next, over, ball } = applyDelivery(state, bowler, played);
        state = next;
        balls.push({
          matchId: 'demo',
          run: 1,
          innings: state.number,
          over,
          ball,
          striker,
          nonStriker,
          bowler,
          ...played,
          scoreRuns: state.runs,
          scoreWickets: state.wickets,
          scoreLegalBalls: state.legalBalls,
          target: state.target,
          battingTeam: state.battingTeam,
          bowlingTeam: state.bowlingTeam,
          end: state.end,
        });
      }
    }
    first ??= state;
  }
  return balls;
}

const publish = (balls: readonly NewBall[]) =>
  balls.map((ball, index) =>
    toBallMessage({ ...ball, seq: index + 1, liveLine: null, at: new Date(0) }),
  );

export const scriptedFacts = (balls: readonly NewBall[] = playScript()) =>
  factsOf({ teams: lineupsFor(1), balls: publish(balls) });

/** Stands in for the database, so questions can be tested without one. */
export function scriptedQueries(
  balls: readonly NewBall[] = playScript(),
): Pick<MatchQueries, 'get' | 'currentRun'> {
  const run = {
    matchId: 'demo',
    title: 'Demo',
    run: 1,
    lastSeq: balls.length,
    teams: lineupsFor(1),
    balls: publish(balls),
  };
  return {
    get: () =>
      Promise.resolve({ ...run, id: 'demo', status: 'live' as const, innings: [], result: null }),
    currentRun: () => Promise.resolve(run),
  };
}
