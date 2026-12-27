import type { Ball } from '@krikbuzz/shared';

/** What can happen on a ball, as far as the words for it are concerned. */
export const SITUATIONS = [
  'dot',
  'single',
  'two',
  'three',
  'four',
  'six',
  'wide',
  'no_ball',
  'bye',
  'leg_bye',
  'bowled',
  'caught',
  'caught_and_bowled',
  'lbw',
  'run_out',
  'stumped',
] as const;

export type Situation = (typeof SITUATIONS)[number];

const BY_RUNS: Readonly<Record<number, Situation>> = {
  0: 'dot',
  1: 'single',
  2: 'two',
  3: 'three',
  4: 'four',
  6: 'six',
};

type Facts = Pick<Ball, 'wicket' | 'extra' | 'batRuns' | 'bowler'>;

/** Null for something no line was written for, such as five runs off the bat. */
export function situationOf({ wicket, extra, batRuns, bowler }: Facts): Situation | null {
  if (wicket) {
    return wicket.kind === 'caught' && wicket.fielder === bowler
      ? 'caught_and_bowled'
      : wicket.kind;
  }
  if (extra) return extra.kind;
  return BY_RUNS[batRuns] ?? null;
}

export type Blank = 'batter' | 'bowler' | 'fielder';

/** `batter` is whoever is out on a wicket, and otherwise the striker. */
export function blanksFor(situation: Situation): readonly Blank[] {
  return situation === 'caught' || situation === 'run_out' || situation === 'stumped'
    ? ['batter', 'bowler', 'fielder']
    : ['batter', 'bowler'];
}
