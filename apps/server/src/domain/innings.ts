import {
  isLegal,
  runsAgainstBowler,
  runsRun,
  totalRuns,
  type Delivery,
  type DismissalKind,
} from './delivery.js';

export const BALLS_PER_OVER = 6;
export const MAX_OVERS = 20;
export const MAX_OVERS_PER_BOWLER = 4;
export const MAX_WICKETS = 10;

export type InningsNumber = 1 | 2;
export type InningsEnd = 'target_reached' | 'all_out' | 'overs_complete';

export interface Dismissal {
  readonly kind: DismissalKind;
  readonly bowler: string;
  readonly fielder: string | null;
}

export interface BatterFigures {
  readonly name: string;
  readonly runs: number;
  readonly balls: number;
  readonly fours: number;
  readonly sixes: number;
  readonly dismissal: Dismissal | null;
}

export interface BowlerFigures {
  readonly name: string;
  readonly legalBalls: number;
  readonly runs: number;
  readonly wickets: number;
  readonly maidens: number;
}

export interface FallOfWicket {
  readonly wicket: number;
  readonly runs: number;
  readonly legalBalls: number;
  readonly player: string;
}

export interface InningsSetup {
  readonly number: InningsNumber;
  readonly battingTeam: string;
  readonly bowlingTeam: string;
  /** Eleven names, in the order they will bat. */
  readonly battingOrder: readonly string[];
  /** Runs needed to win; null in the first innings. */
  readonly target: number | null;
}

export interface InningsState extends InningsSetup {
  readonly runs: number;
  readonly wickets: number;
  readonly legalBalls: number;
  readonly extras: Readonly<Record<'wide' | 'no_ball' | 'bye' | 'leg_bye', number>>;
  /** Everyone who has come in to bat so far. */
  readonly batters: readonly BatterFigures[];
  readonly bowlers: readonly BowlerFigures[];
  readonly fallOfWickets: readonly FallOfWicket[];
  readonly striker: string;
  readonly nonStriker: string;
  /** Null between overs. */
  readonly bowler: string | null;
  readonly previousBowler: string | null;
  readonly runsConcededThisOver: number;
  readonly freeHit: boolean;
  readonly end: InningsEnd | null;
}

export interface AppliedDelivery {
  readonly state: InningsState;
  /** Counted from 1. */
  readonly over: number;
  /** The legal ball being attempted, 1-6. */
  readonly ball: number;
  readonly overCompleted: boolean;
}

const newBatter = (name: string): BatterFigures => ({
  name,
  runs: 0,
  balls: 0,
  fours: 0,
  sixes: 0,
  dismissal: null,
});

const newBowler = (name: string): BowlerFigures => ({
  name,
  legalBalls: 0,
  runs: 0,
  wickets: 0,
  maidens: 0,
});

export function startInnings(setup: InningsSetup): InningsState {
  const [striker, nonStriker] = setup.battingOrder;
  if (striker === undefined || nonStriker === undefined || setup.battingOrder.length !== 11) {
    throw new RangeError('A batting order needs 11 players.');
  }
  return {
    ...setup,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wide: 0, no_ball: 0, bye: 0, leg_bye: 0 },
    batters: [newBatter(striker), newBatter(nonStriker)],
    bowlers: [],
    fallOfWickets: [],
    striker,
    nonStriker,
    bowler: null,
    previousBowler: null,
    runsConcededThisOver: 0,
    freeHit: false,
    end: null,
  };
}

function assertBowlerAllowed(state: InningsState, bowler: string): void {
  if (state.bowler !== null) {
    if (state.bowler !== bowler) throw new RangeError('The bowler cannot change during an over.');
    return;
  }
  if (state.previousBowler === bowler) {
    throw new RangeError('A bowler cannot bowl two overs in a row.');
  }
  const figures = state.bowlers.find(({ name }) => name === bowler);
  if ((figures?.legalBalls ?? 0) >= MAX_OVERS_PER_BOWLER * BALLS_PER_OVER) {
    throw new RangeError('This bowler has no overs left.');
  }
}

function assertDeliveryPossible(state: InningsState, delivery: Delivery): void {
  const { batRuns, extra, wicket } = delivery;
  if (batRuns < 0 || batRuns > 6 || !Number.isInteger(batRuns)) {
    throw new RangeError('Runs off the bat must be 0 to 6.');
  }
  if (extra && (extra.runs < 1 || !Number.isInteger(extra.runs))) {
    throw new RangeError('An extra must add at least one run.');
  }
  if (extra && extra.kind !== 'no_ball' && batRuns > 0) {
    throw new RangeError('Runs off the bat cannot be combined with this extra.');
  }
  if (!wicket || wicket.kind === 'run_out') return;

  if (wicket.end !== 'striker') throw new RangeError('Only a run-out dismisses the non-striker.');
  if (runsRun(delivery) > 0) throw new RangeError('No runs count when this dismissal happens.');
  if (state.freeHit || extra?.kind === 'no_ball') {
    throw new RangeError('Only a run-out is possible on a no-ball or free hit.');
  }
  if (extra?.kind === 'wide' && wicket.kind !== 'stumped') {
    throw new RangeError('Only a stumping or run-out is possible on a wide.');
  }
}

function updateBatter(
  batters: readonly BatterFigures[],
  name: string,
  change: (batter: BatterFigures) => BatterFigures,
): BatterFigures[] {
  return batters.map((batter) => (batter.name === name ? change(batter) : batter));
}

function endOf(state: Omit<InningsState, 'end'>): InningsEnd | null {
  if (state.target !== null && state.runs >= state.target) return 'target_reached';
  if (state.wickets >= MAX_WICKETS) return 'all_out';
  if (state.legalBalls >= MAX_OVERS * BALLS_PER_OVER) return 'overs_complete';
  return null;
}

/**
 * The single place where a ball changes a score. It is a pure function, so
 * replaying the saved balls always rebuilds exactly the same state.
 */
export function applyDelivery(
  state: InningsState,
  bowler: string,
  delivery: Delivery,
): AppliedDelivery {
  if (state.end) throw new RangeError('The innings is over.');
  assertBowlerAllowed(state, bowler);
  assertDeliveryPossible(state, delivery);

  const legal = isLegal(delivery);
  const legalBalls = state.legalBalls + (legal ? 1 : 0);
  const overCompleted = legal && legalBalls % BALLS_PER_OVER === 0;
  const runs = state.runs + totalRuns(delivery);
  const conceded = runsAgainstBowler(delivery);
  const runsConcededThisOver = state.runsConcededThisOver + conceded;
  const { extra, wicket } = delivery;

  let batters = updateBatter(state.batters, state.striker, (batter) => ({
    ...batter,
    runs: batter.runs + delivery.batRuns,
    // A wide cannot be hit, so it is not a ball faced. A no-ball is.
    balls: batter.balls + (extra?.kind === 'wide' ? 0 : 1),
    fours: batter.fours + (delivery.batRuns === 4 ? 1 : 0),
    sixes: batter.sixes + (delivery.batRuns === 6 ? 1 : 0),
  }));

  let ends = { striker: state.striker, nonStriker: state.nonStriker };
  const swapEnds = () => {
    ends = { striker: ends.nonStriker, nonStriker: ends.striker };
  };
  if (runsRun(delivery) % 2 === 1) swapEnds();

  let { wickets, fallOfWickets } = state;
  if (wicket) {
    const player = wicket.end === 'striker' ? state.striker : state.nonStriker;
    wickets += 1;
    fallOfWickets = [...fallOfWickets, { wicket: wickets, runs, legalBalls, player }];
    batters = updateBatter(batters, player, (batter) => ({
      ...batter,
      dismissal: { kind: wicket.kind, bowler, fielder: wicket.fielder },
    }));
    const next = state.battingOrder[batters.length];
    if (next !== undefined) {
      batters.push(newBatter(next));
      ends = ends.striker === player ? { ...ends, striker: next } : { ...ends, nonStriker: next };
    }
  }
  if (overCompleted) swapEnds();

  const known = state.bowlers.some(({ name }) => name === bowler);
  const bowlers = (known ? state.bowlers : [...state.bowlers, newBowler(bowler)]).map((figures) =>
    figures.name === bowler
      ? {
          ...figures,
          legalBalls: figures.legalBalls + (legal ? 1 : 0),
          runs: figures.runs + conceded,
          wickets: figures.wickets + (wicket && wicket.kind !== 'run_out' ? 1 : 0),
          maidens: figures.maidens + (overCompleted && runsConcededThisOver === 0 ? 1 : 0),
        }
      : figures,
  );

  const next: Omit<InningsState, 'end'> = {
    ...state,
    runs,
    wickets,
    legalBalls,
    extras: extra
      ? { ...state.extras, [extra.kind]: state.extras[extra.kind] + extra.runs }
      : state.extras,
    batters,
    bowlers,
    fallOfWickets,
    ...ends,
    bowler: overCompleted ? null : bowler,
    previousBowler: overCompleted ? bowler : state.previousBowler,
    runsConcededThisOver: overCompleted ? 0 : runsConcededThisOver,
    // A free hit carries over if the next ball is a wide or another no-ball.
    freeHit: extra?.kind === 'no_ball' || (state.freeHit && !legal),
  };

  return {
    state: { ...next, end: endOf(next) },
    over: Math.floor(state.legalBalls / BALLS_PER_OVER) + 1,
    ball: (state.legalBalls % BALLS_PER_OVER) + 1,
    overCompleted,
  };
}

/** Cricket notation: 20 legal balls is "3.2". */
export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Runs per over, using true ball counts: 3.2 overs is 20 balls, not 3.2. */
export function runRate(runs: number, legalBalls: number): number {
  return legalBalls === 0 ? 0 : round2((runs * BALLS_PER_OVER) / legalBalls);
}

export function strikeRate(runs: number, balls: number): number {
  return balls === 0 ? 0 : round2((runs * 100) / balls);
}
