import type { Ball, DismissalKind, ExtraKind } from '@krikbuzz/shared';

/** The family name, the way commentators say it. */
export const surname = (name: string): string => name.split(' ').at(-1) ?? name;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const EXTRA_SHORT: Record<ExtraKind, string> = {
  wide: 'wd',
  no_ball: 'nb',
  bye: 'b',
  leg_bye: 'lb',
};

const HOW_OUT: Record<DismissalKind, string> = {
  bowled: 'bowled',
  caught: 'caught',
  lbw: 'leg before wicket',
  run_out: 'run out',
  stumped: 'stumped',
};

export type BallTone = 'wicket' | 'six' | 'four' | 'extra' | 'dot' | 'runs';

export function toneOf(ball: Ball): BallTone {
  if (ball.wicket) return 'wicket';
  if (ball.batRuns === 6) return 'six';
  if (ball.batRuns === 4) return 'four';
  if (ball.extra) return 'extra';
  return ball.runs === 0 ? 'dot' : 'runs';
}

/** What a scorer would write in the book: "4", "W", "1wd". */
export function shortMark(ball: Ball): string {
  if (ball.wicket) return ball.runs > 0 ? `W+${ball.runs}` : 'W';
  if (ball.extra) return `${ball.runs}${EXTRA_SHORT[ball.extra.kind]}`;
  return ball.runs === 0 ? '•' : String(ball.runs);
}

/** The result of the ball in words, built only from the ball itself. */
export function outcome(ball: Ball): string {
  const { wicket, extra, batRuns } = ball;
  const parts: string[] = [];
  if (extra) parts.push(describeExtra(extra.kind, extra.runs, batRuns));
  else if (batRuns === 6) parts.push('Six');
  else if (batRuns === 4) parts.push('Four');
  else if (batRuns > 0) parts.push(plural(batRuns, 'run'));
  else if (!wicket) parts.push('No run');
  if (wicket) {
    const helper =
      wicket.fielder && wicket.kind !== 'bowled' && wicket.kind !== 'lbw'
        ? ` by ${surname(wicket.fielder)}`
        : '';
    parts.push(`${surname(wicket.player)} is out, ${HOW_OUT[wicket.kind]}${helper}`);
  }
  return parts.join('. ');
}

function describeExtra(kind: ExtraKind, runs: number, batRuns: number): string {
  switch (kind) {
    case 'wide':
      return runs === 1 ? 'Wide' : `Wide, ${plural(runs, 'run')}`;
    case 'no_ball':
      return batRuns === 0 ? 'No-ball' : `No-ball, ${plural(batRuns, 'run')} off the bat`;
    case 'bye':
      return plural(runs, 'bye');
    case 'leg_bye':
      return plural(runs, 'leg bye');
  }
}

/** For screen readers, which would read "•" and "1wd" badly. */
export function spokenBall(ball: Ball): string {
  return `${surname(ball.bowler)} to ${surname(ball.striker)}. ${outcome(ball)}.`;
}
