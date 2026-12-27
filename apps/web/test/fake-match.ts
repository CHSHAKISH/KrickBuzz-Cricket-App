import type { Ball, CurrentRun, Lineup } from '@krikbuzz/shared';
import {
  applyDelivery,
  isLegal,
  openInnings,
  toScore,
  totalRuns,
  type Delivery,
  type InningsState,
  type Lineups,
} from '@krikbuzz/shared/cricket';

const lineup = (id: string, name: string): Lineup => ({
  id,
  name,
  shortName: id.toUpperCase(),
  players: Array.from({ length: 11 }, (_, index) => `${name} Player${index + 1}`),
});

const TEAMS: Lineups = [lineup('rr', 'Reds'), lineup('bb', 'Blues')];

export const single: Delivery = { batRuns: 1, extra: null, wicket: null };
export const dot: Delivery = { batRuns: 0, extra: null, wicket: null };
export const four: Delivery = { batRuns: 4, extra: null, wicket: null };
export const six: Delivery = { batRuns: 6, extra: null, wicket: null };
export const wide: Delivery = { batRuns: 0, extra: { kind: 'wide', runs: 1 }, wicket: null };
export const bowled: Delivery = {
  batRuns: 0,
  extra: null,
  wicket: { kind: 'bowled', end: 'striker', fielder: null },
};

/** A small server: it bowls real balls with the real rules, and answers `/current`. */
export class FakeMatch {
  run = 1;
  seq = 0;
  all: Ball[] = [];
  innings: InningsState[] = [];

  bowl(delivery: Delivery = single): Ball {
    if (this.innings[1]?.end) this.startNextRun();
    let current = this.innings.at(-1);
    if (!current || current.end) {
      current = openInnings(TEAMS, current);
      this.innings.push(current);
    }
    const over = Math.floor(current.legalBalls / 6);
    const bowler = TEAMS[2 - current.number]?.players[10 - (over % 5)] ?? '';
    const { state, over: number, ball } = applyDelivery(current, bowler, delivery);
    this.innings[this.innings.length - 1] = state;
    this.seq += 1;
    const { wicket } = delivery;
    const message: Ball = {
      type: 'ball',
      matchId: 'demo',
      seq: this.seq,
      run: this.run,
      innings: state.number,
      over: number,
      ball,
      legal: isLegal(delivery),
      striker: current.striker,
      nonStriker: current.nonStriker,
      bowler,
      runs: totalRuns(delivery),
      batRuns: delivery.batRuns,
      extra: delivery.extra,
      wicket: wicket && { kind: wicket.kind, player: current.striker, fielder: wicket.fielder },
      score: toScore(state.runs, state.wickets, state.legalBalls, state.target),
      commentary: `Line for ball ${this.seq}.`,
      at: new Date(1_800_000_000_000 + this.seq * 2_300).toISOString(),
    };
    this.all.push(message);
    return message;
  }

  bowlMany(count: number, delivery?: Delivery): Ball[] {
    return Array.from({ length: count }, () => this.bowl(delivery));
  }

  startNextRun(): void {
    this.run += 1;
    this.innings = [];
  }

  current(): CurrentRun {
    return {
      matchId: 'demo',
      title: 'Test match',
      run: this.run,
      lastSeq: this.seq,
      teams: [...TEAMS],
      balls: this.all.filter(({ run }) => run === this.run),
    };
  }
}
