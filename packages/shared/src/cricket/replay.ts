import type { Ball } from '../ball.js';
import type { Lineup } from '../match.js';
import { applyDelivery, startInnings, type InningsState } from './innings.js';

/** The two teams of one run. The first one bats first. */
export type Lineups = readonly [Lineup, Lineup];

export function openInnings(lineups: Lineups, first: InningsState | undefined): InningsState {
  const [batting, bowling] = first ? [lineups[1], lineups[0]] : lineups;
  return startInnings({
    number: first ? 2 : 1,
    battingTeam: batting.id,
    bowlingTeam: bowling.id,
    battingOrder: batting.players,
    target: first ? first.runs + 1 : null,
  });
}

/**
 * Adds one published ball to the innings of its run. The result is checked
 * against the total sent with the ball, so a wrong score is never shown silently.
 */
export function playBall(
  lineups: Lineups,
  innings: readonly InningsState[],
  ball: Ball,
): InningsState[] {
  const index = ball.innings - 1;
  const current = innings[index] ?? openInnings(lineups, innings[0]);
  const { batRuns, extra, wicket, score } = ball;
  const { state } = applyDelivery(current, ball.bowler, {
    batRuns,
    extra,
    wicket: wicket && {
      kind: wicket.kind,
      end: wicket.player === ball.striker ? 'striker' : 'non_striker',
      fielder: wicket.fielder,
    },
  });
  if (
    current.striker !== ball.striker ||
    state.runs !== score.runs ||
    state.wickets !== score.wickets ||
    state.legalBalls !== score.legalBalls
  ) {
    throw new RangeError(`The score does not match at ball ${ball.seq}.`);
  }
  return [...innings.slice(0, index), state];
}

export function replayBalls(lineups: Lineups, balls: readonly Ball[]): InningsState[] {
  return balls.reduce<InningsState[]>((innings, ball) => playBall(lineups, innings, ball), []);
}
