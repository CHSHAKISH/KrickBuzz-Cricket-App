import type { Ball, DismissalKind } from '@krikbuzz/shared';

const HOW_OUT: Record<DismissalKind, string> = {
  bowled: 'bowled',
  caught: 'caught',
  lbw: 'leg before wicket',
  run_out: 'run out',
  stumped: 'stumped',
};

export interface AlertText {
  title: string;
  body: string;
}

/** The words of an alert, built only from the ball. Null if no wicket fell. */
export function wicketText(
  { wicket, bowler, score }: Pick<Ball, 'wicket' | 'bowler' | 'score'>,
  team: string,
): AlertText | null {
  if (!wicket) return null;
  const { player, kind, fielder } = wicket;
  const by = fielder !== null && kind !== 'bowled' && kind !== 'lbw' ? ` by ${fielder}` : '';
  // The bowler gets no credit for a run-out.
  const bowled = kind === 'run_out' ? '' : `. Bowler: ${bowler}`;
  return {
    title: `Wicket! ${team} ${score.runs}/${score.wickets} (${score.overs})`,
    body: `${player} is out, ${HOW_OUT[kind]}${by}${bowled}.`,
  };
}
