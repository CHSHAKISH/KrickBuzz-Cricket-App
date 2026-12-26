import type { Delivery } from '../domain/delivery.js';
import { applyDelivery, startInnings, type InningsState } from '../domain/innings.js';
import { fixtureFor } from '../domain/teams.js';
import type { BallRecord } from './ports.js';

export function openInnings(run: number, first: InningsState | undefined): InningsState {
  const { battingFirst, bowlingFirst } = fixtureFor(run);
  const [batting, bowling] = first ? [bowlingFirst, battingFirst] : [battingFirst, bowlingFirst];
  return startInnings({
    number: first ? 2 : 1,
    battingTeam: batting.id,
    bowlingTeam: bowling.id,
    battingOrder: batting.players,
    target: first ? first.runs + 1 : null,
  });
}

const toDelivery = ({ batRuns, extra, wicket }: BallRecord): Delivery => ({
  batRuns,
  extra,
  wicket,
});

/**
 * Rebuilds the innings of one run from its saved balls and checks every step
 * against the saved total, so a wrong scorecard can never be shown silently.
 */
export function replayRun(run: number, records: readonly BallRecord[]): InningsState[] {
  const innings: InningsState[] = [];
  for (const record of records) {
    const index = record.innings - 1;
    const current = innings[index] ?? openInnings(run, innings[0]);
    const { state } = applyDelivery(current, record.bowler, toDelivery(record));
    if (
      state.runs !== record.scoreRuns ||
      state.wickets !== record.scoreWickets ||
      state.legalBalls !== record.scoreLegalBalls
    ) {
      throw new RangeError(`Saved score does not match at ball ${record.seq}.`);
    }
    innings[index] = state;
  }
  return innings;
}
