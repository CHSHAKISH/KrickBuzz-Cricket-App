import type { DismissalKind } from '@krikbuzz/shared';
import {
  BALLS_PER_OVER,
  MAX_OVERS,
  MAX_OVERS_PER_BOWLER,
  type Delivery,
  type InningsState,
} from '@krikbuzz/shared/cricket';
import { bowlersOf, keeperOf, type Squad } from './teams.js';

/** Returns a number from 0 (included) to 1 (excluded). */
export type Random = () => number;

type Outcome =
  | 'dot'
  | 'one'
  | 'two'
  | 'three'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'no_ball'
  | 'bye'
  | 'leg_bye';

/** Rough T20 frequencies; about 160 runs and 6 wickets an innings after adjustments. */
const BASE_WEIGHTS: Readonly<Record<Outcome, number>> = {
  dot: 33,
  one: 37,
  two: 7,
  three: 0.5,
  four: 11,
  six: 5,
  wicket: 4.6,
  wide: 3.2,
  no_ball: 0.6,
  bye: 0.5,
  leg_bye: 1.5,
};

/** Batting ability by position, from opener to number eleven. */
const BATTING_SKILL = [0.8, 0.75, 0.85, 0.8, 0.7, 0.65, 0.55, 0.4, 0.3, 0.2, 0.15];

const DISMISSAL_WEIGHTS: Readonly<Record<DismissalKind, number>> = {
  caught: 60,
  bowled: 18,
  lbw: 9,
  run_out: 9,
  stumped: 4,
};

function pickWeighted<Key extends string>(
  weights: Readonly<Record<Key, number>>,
  random: Random,
): Key {
  const entries = Object.entries(weights) as [Key, number][];
  let remaining = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [key, weight] of entries) {
    remaining -= weight;
    if (remaining < 0) return key;
  }
  throw new RangeError('Weights must include a positive number.');
}

function pickOne<Item>(items: readonly Item[], random: Random): Item {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new RangeError('Nothing to choose from.');
  return item;
}

/** 0 when the chase is comfortable, rising to 1 when 16 or more an over are needed. */
function chasePressure(state: InningsState): number {
  if (state.target === null) return 0;
  const ballsLeft = MAX_OVERS * BALLS_PER_OVER - state.legalBalls;
  const requiredRate = ((state.target - state.runs) * BALLS_PER_OVER) / ballsLeft;
  return Math.min(1, Math.max(0, (requiredRate - 8) / 8));
}

function outcomeWeights(state: InningsState): Record<Outcome, number> {
  const skill = BATTING_SKILL[state.battingOrder.indexOf(state.striker)] ?? 0.5;
  const over = Math.floor(state.legalBalls / BALLS_PER_OVER) + 1;
  const powerplay = over <= 6;
  const death = over >= 17;
  const pressure = chasePressure(state);
  const boundary = (0.4 + skill * 0.8) * (1 + pressure * 0.6);

  return {
    ...BASE_WEIGHTS,
    dot: BASE_WEIGHTS.dot * (death ? 0.8 : 1),
    four: BASE_WEIGHTS.four * boundary * (powerplay ? 1.25 : 1),
    six: BASE_WEIGHTS.six * boundary * (death ? 1.8 : 1),
    wicket:
      BASE_WEIGHTS.wicket *
      (1.7 - skill) *
      (death ? 1.4 : 1) *
      (1 + pressure * 0.7) *
      (state.freeHit ? 0.1 : 1),
  };
}

function wicketDelivery(state: InningsState, fielding: Squad, random: Random): Delivery {
  const kind = state.freeHit ? 'run_out' : pickWeighted(DISMISSAL_WEIGHTS, random);
  switch (kind) {
    case 'run_out':
      return {
        batRuns: random() < 0.4 ? 1 : 0,
        extra: null,
        wicket: {
          kind,
          end: random() < 0.5 ? 'striker' : 'non_striker',
          fielder: pickOne(fielding.players, random),
        },
      };
    case 'caught':
      return {
        batRuns: 0,
        extra: null,
        wicket: { kind, end: 'striker', fielder: pickOne(fielding.players, random) },
      };
    case 'stumped':
      return {
        batRuns: 0,
        extra: null,
        wicket: { kind, end: 'striker', fielder: keeperOf(fielding) },
      };
    case 'bowled':
    case 'lbw':
      return { batRuns: 0, extra: null, wicket: { kind, end: 'striker', fielder: null } };
  }
}

const RUNS = { dot: 0, one: 1, two: 2, three: 3, four: 4, six: 6 } as const;

export function generateDelivery(state: InningsState, fielding: Squad, random: Random): Delivery {
  const outcome = pickWeighted(outcomeWeights(state), random);
  switch (outcome) {
    case 'wicket':
      return wicketDelivery(state, fielding, random);
    case 'wide':
      return {
        batRuns: 0,
        // Usually one; sometimes the batters run, or the ball reaches the boundary.
        extra: { kind: 'wide', runs: pickOne([1, 1, 1, 1, 1, 1, 1, 1, 2, 5], random) },
        wicket: null,
      };
    case 'no_ball':
      return {
        batRuns: pickOne([0, 1, 1, 2, 4, 6], random),
        extra: { kind: 'no_ball', runs: 1 },
        wicket: null,
      };
    case 'bye':
    case 'leg_bye':
      return {
        batRuns: 0,
        extra: { kind: outcome, runs: pickOne([1, 1, 1, 1, 4], random) },
        wicket: null,
      };
    default:
      return { batRuns: RUNS[outcome], extra: null, wicket: null };
  }
}

/**
 * Prefers bowlers with the most overs left. That guarantees the last overs can
 * always be covered without anyone bowling twice in a row or more than four.
 */
export function chooseBowler(state: InningsState, fielding: Squad, random: Random): string {
  if (state.bowler !== null) return state.bowler;
  const ballsBowled = (name: string) =>
    state.bowlers.find((figures) => figures.name === name)?.legalBalls ?? 0;
  const available = bowlersOf(fielding).filter(
    (name) =>
      name !== state.previousBowler && ballsBowled(name) < MAX_OVERS_PER_BOWLER * BALLS_PER_OVER,
  );
  const fewest = Math.min(...available.map(ballsBowled));
  return pickOne(
    available.filter((name) => ballsBowled(name) === fewest),
    random,
  );
}
