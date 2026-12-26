import type { Ball } from '@krikbuzz/shared';

export interface OverSummary {
  /** Innings and over, for example "2-14". */
  key: string;
  innings: number;
  over: number;
  /** Newest first, as the feed shows them. */
  balls: Ball[];
  runs: number;
  wickets: number;
  complete: boolean;
}

/** Groups balls into overs, newest first. */
export function oversOf(balls: readonly Ball[]): OverSummary[] {
  const overs: OverSummary[] = [];
  for (const ball of balls) {
    const key = `${ball.innings}-${ball.over}`;
    let over = overs[0];
    if (over?.key !== key) {
      over = {
        key,
        innings: ball.innings,
        over: ball.over,
        balls: [],
        runs: 0,
        wickets: 0,
        complete: false,
      };
      overs.unshift(over);
    }
    over.balls.unshift(ball);
    over.runs += ball.runs;
    over.wickets += ball.wicket ? 1 : 0;
    over.complete = ball.legal && ball.ball === 6;
  }
  return overs;
}
