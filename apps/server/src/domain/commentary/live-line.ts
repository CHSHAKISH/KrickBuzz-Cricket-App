import type { Ball } from '@krikbuzz/shared';
import { problemWithLine } from './check-line.js';
import { situationOf } from './situation.js';

const surname = (name: string): string => name.split(' ').at(-1) ?? name;

const scoreOf = ({ score }: Ball) => `${score.runs}/${score.wickets}`;

/** Everything the AI is told about a ball. It can only repeat what is in here. */
export function factsOf(ball: Ball): Record<string, string | null> {
  const { wicket } = ball;
  return {
    event: situationOf(ball)?.replaceAll('_', ' ') ?? null,
    batter: surname(wicket?.player ?? ball.striker),
    bowler: surname(ball.bowler),
    fielder: wicket?.fielder ? surname(wicket.fielder) : null,
    score: scoreOf(ball),
  };
}

/**
 * Checks a line the AI wrote for one ball: the names and the score of that ball may
 * appear, and beyond that it must pass the same test as the lines written in advance.
 * Returns the problem, or null.
 */
export function problemWithLiveLine(text: string, ball: Ball): string | null {
  const situation = situationOf(ball);
  if (situation === null) return 'no situation';
  const { batter, bowler, fielder } = factsOf(ball);
  let line = text.replaceAll(new RegExp(`(?<![\\d/])${scoreOf(ball)}(?![\\d/])`, 'g'), 'that');
  for (const [blank, name] of Object.entries({ batter, bowler, fielder })) {
    if (name) line = line.replaceAll(new RegExp(`\\b${name}\\b`, 'g'), `{${blank}}`);
  }
  return problemWithLine(line, situation);
}
