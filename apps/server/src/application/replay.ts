import type { Lineup } from '@krikbuzz/shared';
import { replayBalls, type InningsState } from '@krikbuzz/shared/cricket';
import { fixtureFor, type Squad } from '../domain/teams.js';
import { toBallMessage } from './messages.js';
import type { BallRecord } from './ports.js';

const toLineup = ({ id, name, shortName, players }: Squad): Lineup => ({
  id,
  name,
  shortName,
  players: [...players],
});

export function lineupsFor(run: number): [Lineup, Lineup] {
  const { battingFirst, bowlingFirst } = fixtureFor(run);
  return [toLineup(battingFirst), toLineup(bowlingFirst)];
}

/** Rebuilds the innings of one run from its saved balls, checking every saved total. */
export function replayRun(run: number, records: readonly BallRecord[]): InningsState[] {
  return replayBalls(lineupsFor(run), records.map(toBallMessage));
}
