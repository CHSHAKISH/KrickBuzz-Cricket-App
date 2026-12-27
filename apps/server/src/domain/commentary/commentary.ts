import type { Ball } from '@krikbuzz/shared';
import { LINES } from './lines.js';
import { situationOf } from './situation.js';

type Facts = Pick<Ball, 'seq' | 'striker' | 'bowler' | 'batRuns' | 'extra' | 'wicket'>;

/** Without a common factor with the length of any list, so every line gets its turn. */
const STEP = 7;

const surname = (name: string): string => name.split(' ').at(-1) ?? name;

function fill(line: string, { striker, bowler, wicket }: Facts): string {
  return line
    .replaceAll('{batter}', surname(wicket?.player ?? striker))
    .replaceAll('{bowler}', surname(bowler))
    .replaceAll('{fielder}', surname(wicket?.fielder ?? 'the fielder'));
}

/** Lines for the same situation, starting `offset` places after the one this ball gets. */
function pick(ball: Facts, offset: number): string | undefined {
  const situation = situationOf(ball);
  if (situation === null) return undefined;
  const lines = LINES[situation];
  const line = lines[(ball.seq * STEP + offset) % lines.length];
  return line && fill(line, ball);
}

/**
 * The line for a ball, from the lines the AI wrote in advance. It depends on nothing but
 * the ball, so it takes no time, every server picks the same one, and replays repeat it.
 */
export function lineFor(ball: Facts): string {
  return pick(ball, 0) ?? `${surname(ball.bowler)} to ${surname(ball.striker)}.`;
}

/** Shows the AI how a good line about this ball sounds. */
export function examplesFor(ball: Facts): string[] {
  return [1, 2, 3].flatMap((offset) => pick(ball, offset) ?? []);
}
