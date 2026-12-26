import type { Ball } from '@krikbuzz/shared';
import { AppError } from './errors.js';

interface Bowler {
  bowl(): Promise<Ball>;
}

/** Lets an admin move a match forward. It uses the live match engine, so every rule still applies. */
export class SimulateBalls {
  constructor(private readonly engines: ReadonlyMap<string, Bowler>) {}

  async run(matchId: string, count: number): Promise<Ball[]> {
    const engine = this.engines.get(matchId);
    if (!engine) throw new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');
    const balls: Ball[] = [];
    while (balls.length < count) balls.push(await engine.bowl());
    return balls;
  }
}
