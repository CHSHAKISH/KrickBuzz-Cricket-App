import type { Ball } from '@krikbuzz/shared';
import { LINES } from './lines.js';
import { situationOf } from './situation.js';

type Facts = Pick<Ball, 'seq' | 'striker' | 'bowler' | 'batRuns' | 'extra' | 'wicket'>;

/** Without a common factor with the length of any list, so every line gets its turn. */
const STEP = 7;

const surname = (name: string): string => name.split(' ').at(-1) ?? name;

/**
 * The line for a ball, from the lines the AI wrote in advance. It depends on nothing but
 * the ball, so it takes no time, every server picks the same one, and replays repeat it.
 */
export function lineFor(ball: Facts): string {
  const situation = situationOf(ball);
  const lines = situation === null ? [] : LINES[situation];
  const line = lines[(ball.seq * STEP) % lines.length];
  const batter = surname(ball.wicket?.player ?? ball.striker);
  const bowler = surname(ball.bowler);
  if (line === undefined) return `${bowler} to ${batter}.`;
  return line
    .replaceAll('{batter}', batter)
    .replaceAll('{bowler}', bowler)
    .replaceAll('{fielder}', surname(ball.wicket?.fielder ?? 'the fielder'));
}
