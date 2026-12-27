import type { Ball, InningsScorecard } from '@krikbuzz/shared';
import { BALLS_PER_OVER, MAX_OVERS } from '@krikbuzz/shared/cricket';

/** One true thing about an innings. All its numbers come from the saved balls. */
export interface Fact {
  readonly id: string;
  /** Our own headline, for when no AI wrote a better one. */
  readonly title: string;
  readonly detail: string;
  /** The players it is about. A headline may name nobody else. */
  readonly names: readonly string[];
}

const POWERPLAY_OVERS = 6;
const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const oversText = (overs: string) =>
  overs === '1.0' ? '1 over' : `${overs.replace(/\.0$/, '')} overs`;

/** The first row with the highest value. */
function best<T>(rows: readonly T[], value: (row: T) => number): T | undefined {
  return rows.reduce<T | undefined>(
    (top, row) => (top === undefined || value(row) > value(top) ? row : top),
    undefined,
  );
}

/** The runs added between two wickets, or up to the end of the innings. */
function partnerships({ fallOfWickets, score }: InningsScorecard) {
  const marks = [0, ...fallOfWickets.map(({ runs }) => runs), score.runs];
  return marks.slice(1).map((runs, index) => ({
    runs: runs - (marks[index] ?? 0),
    wicket: index + 1,
  }));
}

function overs(balls: readonly Ball[]) {
  const groups = Map.groupBy(balls, ({ over }) => over);
  return [...groups].map(([number, group]) => ({
    number,
    runs: group.reduce((sum, { runs }) => sum + runs, 0),
    bowler: group[0]?.bowler ?? '',
  }));
}

/** Everything worth telling about a finished innings, best first. There are always three or more. */
export function factsAbout(innings: InningsScorecard, balls: readonly Ball[]): Fact[] {
  const { battingTeam, batters, bowlers, extras, score } = innings;
  const facts: Fact[] = [];

  const scorer = best(batters, ({ runs }) => runs);
  if (scorer) {
    facts.push({
      id: 'top_scorer',
      title: `${scorer.name} leads the scoring`,
      detail: `${scorer.name} made the highest score of the innings: ${plural(scorer.runs, 'run')} from ${plural(scorer.balls, 'ball')}, with ${plural(scorer.fours, 'four')} and ${plural(scorer.sixes, 'six', 'sixes')}.`,
      names: [scorer.name],
    });
  }
  const bowler = best(bowlers, ({ wickets, runs }) => wickets * 1_000 - runs);
  if (bowler) {
    facts.push({
      id: 'best_bowler',
      title: `${bowler.name} is the pick of the bowlers`,
      detail: `${bowler.name} had the best figures: ${plural(bowler.wickets, 'wicket')} for ${plural(bowler.runs, 'run')} in ${oversText(bowler.overs)}.`,
      names: [bowler.name],
    });
  }
  const stand = best(partnerships(innings), ({ runs }) => runs);
  if (stand) {
    facts.push({
      id: 'best_partnership',
      title: 'The partnership that added most',
      detail: `The biggest partnership brought ${plural(stand.runs, 'run')}, for wicket number ${stand.wicket}.`,
      names: [],
    });
  }
  const over = best(overs(balls), ({ runs }) => runs);
  if (over) {
    facts.push({
      id: 'best_over',
      title: 'The most expensive over',
      detail: `The batters took ${plural(over.runs, 'run')} from over ${over.number}, bowled by ${over.bowler}.`,
      // Left out, because headlines tended to praise the bowler for it.
      names: [],
    });
  }
  const start = balls.findLast((ball) => ball.over <= POWERPLAY_OVERS)?.score;
  if (start?.legalBalls === POWERPLAY_OVERS * BALLS_PER_OVER) {
    facts.push({
      id: 'start',
      title: `How ${battingTeam.name} started`,
      detail: `${battingTeam.name} were ${start.runs}/${start.wickets} after ${POWERPLAY_OVERS} overs.`,
      names: [],
    });
  }
  const fours = batters.reduce((sum, batter) => sum + batter.fours, 0);
  const sixes = batters.reduce((sum, batter) => sum + batter.sixes, 0);
  facts.push({
    id: 'boundaries',
    title: 'Runs in boundaries',
    detail: `${battingTeam.name} hit ${plural(fours, 'four')} and ${plural(sixes, 'six', 'sixes')}: ${fours * 4 + sixes * 6} of their ${plural(score.runs, 'run')}.`,
    names: [],
  });
  facts.push({
    id: 'extras',
    title: 'What the bowlers gave away',
    detail: `${battingTeam.name} received ${plural(extras.total, 'extra run')}.`,
    names: [],
  });
  return facts;
}

/** The plain story of the innings, always shown, whoever writes the rest. */
export function overview(innings: InningsScorecard, result: string | null): string {
  const { battingTeam, bowlingTeam, score } = innings;
  const at =
    score.wickets === 10
      ? `were all out for ${score.runs} in ${oversText(score.overs)}`
      : `made ${score.runs}/${score.wickets} in ${oversText(score.overs)}`;
  const next =
    innings.innings === 1
      ? `${bowlingTeam.name} need ${score.runs + 1} runs in ${MAX_OVERS} overs to win.`
      : `${result ?? ''}.`;
  return `${battingTeam.name} ${at}. ${next}`;
}
