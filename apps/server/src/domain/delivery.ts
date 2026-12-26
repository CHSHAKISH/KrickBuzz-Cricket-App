export type ExtraKind = 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type DismissalKind = 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped';

export interface Extra {
  readonly kind: ExtraKind;
  /** Includes the one-run penalty for wides and no-balls. */
  readonly runs: number;
}

export interface Wicket {
  readonly kind: DismissalKind;
  /** Only a run-out can dismiss the non-striker. */
  readonly end: 'striker' | 'non_striker';
  readonly fielder: string | null;
}

/** What happened on one ball, before it is applied to a score. */
export interface Delivery {
  readonly batRuns: number;
  readonly extra: Extra | null;
  readonly wicket: Wicket | null;
}

/** Wides and no-balls must be bowled again, so they do not count towards the over. */
export function isLegal(delivery: Delivery): boolean {
  return delivery.extra?.kind !== 'wide' && delivery.extra?.kind !== 'no_ball';
}

export function totalRuns(delivery: Delivery): number {
  return delivery.batRuns + (delivery.extra?.runs ?? 0);
}

/** Byes and leg byes are not the bowler's fault. */
export function runsAgainstBowler({ batRuns, extra }: Delivery): number {
  const chargeable = extra?.kind === 'wide' || extra?.kind === 'no_ball';
  return batRuns + (chargeable ? extra.runs : 0);
}

/** How many times the batters crossed, which decides who faces next. */
export function runsRun(delivery: Delivery): number {
  switch (delivery.extra?.kind) {
    case 'wide':
      return delivery.extra.runs - 1;
    case 'bye':
    case 'leg_bye':
      return delivery.extra.runs;
    case 'no_ball':
    case undefined:
      return delivery.batRuns;
  }
}
