import type { Ball, InningsNumber, InningsScorecard, Lineup, Scorecard } from '@krikbuzz/shared';
import { closesOver, MAX_OVERS, BALLS_PER_OVER, type Lineups } from '@krikbuzz/shared/cricket';
import type { Lookup, LookupName } from './lookup.js';
import { findPlayer, findTeam } from './names.js';

/** The match as it was saved. Every number in an answer comes from here. */
export interface MatchFacts {
  readonly teams: Lineups;
  readonly innings: readonly InningsScorecard[];
  readonly balls: readonly Ball[];
  readonly result: Scorecard['result'];
}

/** The part of the match a question is about. */
interface Scope {
  readonly facts: MatchFacts;
  readonly lookup: Lookup;
  readonly team: Lineup | null;
  /** The latest innings bowled. */
  readonly current: InningsScorecard;
  /** The innings the fan asked for, or else the current one. */
  readonly asked: InningsScorecard;
  /** The innings a "most" or "best" is looked for in: all, unless the fan chose. */
  readonly batting: readonly InningsScorecard[];
  readonly bowling: readonly InningsScorecard[];
}

type Batter = InningsScorecard['batters'][number];
type Bowler = InningsScorecard['bowlers'][number];

const MIN_BALLS = 10;
const ORDINAL: Record<InningsNumber, string> = { 1: 'first', 2: 'second' };

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;
const list = (items: readonly string[]) =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
const shortOvers = (overs: string) => overs.replace(/\.0$/, '');
const oversText = (overs: string) => `${shortOvers(overs)} ${overs === '1.0' ? 'over' : 'overs'}`;
const total = ({ score }: InningsScorecard) => `${score.runs}/${score.wickets}`;
const ballsOf = (overs: string) => {
  const [whole = 0, rest = 0] = overs.split('.').map(Number);
  return whole * BALLS_PER_OVER + rest;
};

/** Everyone who shares the highest value. */
function leaders<T>(rows: readonly T[], value: (row: T) => number): T[] {
  const best = Math.max(...rows.map(value));
  return rows.filter((row) => value(row) === best);
}

function howOut({ dismissal }: Batter): string {
  if (!dismissal) return 'not out';
  const { kind, bowler, fielder } = dismissal;
  switch (kind) {
    case 'bowled':
      return `bowled by ${bowler}`;
    case 'lbw':
      return `lbw to ${bowler}`;
    case 'caught':
      return fielder === bowler || fielder === null
        ? `caught and bowled by ${bowler}`
        : `caught by ${fielder} off ${bowler}`;
    case 'stumped':
      return fielder === null
        ? `stumped off ${bowler}`
        : `stumped by ${fielder} off the bowling of ${bowler}`;
    case 'run_out':
      return fielder === null ? 'run out' : `run out by ${fielder}`;
  }
}

/** Says which part of the match was searched, so an answer is true on its own. */
function where({ lookup, team }: Scope): string {
  const parts = [
    team && `for ${team.name}`,
    lookup.innings && `in the ${ORDINAL[lookup.innings]} innings`,
  ].filter((part) => part !== null);
  return parts.length === 0 ? 'in this match' : parts.join(' ');
}

const battersOf = ({ batting }: Scope) => batting.flatMap(({ batters }) => batters);
const bowlersOf = ({ bowling }: Scope) => bowling.flatMap(({ bowlers }) => bowlers);

function score(innings: InningsScorecard): string {
  const { score: at, battingTeam, complete } = innings;
  return complete
    ? `${battingTeam.name} finished on ${total(innings)} in ${oversText(at.overs)}.`
    : `${battingTeam.name} are ${total(innings)} after ${shortOvers(at.overs)} of ${MAX_OVERS} overs.`;
}

function chase({ facts, current }: Scope): string {
  const { target, runs, legalBalls } = current.score;
  if (target === null) {
    return `There is no target yet, because ${current.bowlingTeam.name} have not batted. ${score(current)}`;
  }
  if (facts.result !== null) return `${facts.result}. The target was ${target}.`;
  const need = target - runs;
  const left = MAX_OVERS * BALLS_PER_OVER - legalBalls;
  const rate = Math.round((need * BALLS_PER_OVER * 100) / left) / 100;
  return `${current.battingTeam.name} need ${plural(need, 'run')} from ${plural(left, 'ball')} to reach the target of ${target}. That is ${rate} runs an over.`;
}

function most(scope: Scope, key: 'fours' | 'sixes', one: string): string {
  const top = leaders(battersOf(scope), (batter) => batter[key]);
  const count = top[0]?.[key] ?? 0;
  if (count === 0) return `Nobody has hit a ${one} yet ${where(scope)}.`;
  const names = list(top.map(({ name }) => name));
  return top.length === 1
    ? `${names} has hit the most ${key} ${where(scope)}: ${count}.`
    : `${names} have hit the most ${key} ${where(scope)}: ${count} each.`;
}

function topScorer(scope: Scope): string {
  const top = leaders(battersOf(scope), ({ runs }) => runs);
  const [first] = top;
  if (!first || first.runs === 0) return `No batter has scored a run yet ${where(scope)}.`;
  if (top.length === 1) {
    return `${first.name} is the top scorer ${where(scope)} with ${plural(first.runs, 'run')} from ${plural(first.balls, 'ball')}.`;
  }
  const names = list(top.map(({ name }) => name));
  return `${names} are the top scorers ${where(scope)} with ${plural(first.runs, 'run')} each.`;
}

const figures = ({ wickets, runs, overs }: Bowler) =>
  `${plural(wickets, 'wicket')} for ${plural(runs, 'run')} in ${oversText(overs)}`;

function bestBowler(scope: Scope): string {
  const top = leaders(
    leaders(bowlersOf(scope), ({ wickets }) => wickets),
    ({ runs }) => -runs,
  );
  if ((top[0]?.wickets ?? 0) === 0) return `No bowler has taken a wicket yet ${where(scope)}.`;
  const each = list(top.map((bowler) => `${bowler.name} (${figures(bowler)})`));
  return `Best bowling ${where(scope)}: ${each}.`;
}

function bestStrikeRate(scope: Scope): string {
  const rows = battersOf(scope).filter(({ balls }) => balls >= MIN_BALLS);
  if (rows.length === 0) return `Nobody has faced ${MIN_BALLS} balls yet ${where(scope)}.`;
  const each = leaders(rows, ({ strikeRate }) => strikeRate).map(
    ({ name, strikeRate, runs, balls }) =>
      `${name} with ${strikeRate} (${plural(runs, 'run')} from ${balls} balls)`,
  );
  return `Best strike rate ${where(scope)}, for batters who faced at least ${MIN_BALLS} balls: ${list(each)}.`;
}

function bestEconomy(scope: Scope): string {
  const rows = bowlersOf(scope).filter(({ overs }) => ballsOf(overs) >= BALLS_PER_OVER);
  if (rows.length === 0) return `Nobody has bowled a full over yet ${where(scope)}.`;
  const each = leaders(rows, ({ economy }) => -economy).map(
    ({ name, economy, overs }) => `${name} with ${economy} runs an over in ${oversText(overs)}`,
  );
  return `Best economy ${where(scope)}, for bowlers with at least 1 over: ${list(each)}.`;
}

function player({ facts, lookup }: Scope): string | null {
  const name = lookup.player === null ? null : findPlayer(facts.teams, lookup.player);
  if (name === null) return null;
  const innings = facts.innings.find(
    ({ battingTeam }) => sideOf(facts, name).id === battingTeam.id,
  );
  const batter = innings?.batters.find((row) => row.name === name);
  const bowler = facts.innings.flatMap(({ bowlers }) => bowlers).find((row) => row.name === name);

  const sentences: string[] = [];
  if (batter) {
    const { runs, balls, fours, sixes, strikeRate } = batter;
    const state = !batter.dismissal && !innings?.complete ? 'still batting' : howOut(batter);
    sentences.push(
      `${name} has ${plural(runs, 'run')} from ${plural(balls, 'ball')}, with ${plural(fours, 'four')} and ${plural(sixes, 'six', 'sixes')}, strike rate ${strikeRate}: ${state}.`,
    );
  } else {
    sentences.push(`${name} ${innings?.complete ? 'did not bat' : 'has not batted yet'}.`);
  }
  if (bowler) sentences.push(`With the ball: ${figures(bowler)}, economy ${bowler.economy}.`);
  return sentences.join(' ');
}

const sideOf = ({ teams }: MatchFacts, name: string) =>
  teams[0].players.includes(name) ? teams[0] : teams[1];

function atCrease({ current }: Scope): string {
  const { striker, nonStriker, bowler, batters } = current;
  if (striker === null || nonStriker === null) {
    return `Nobody is batting right now, because the innings is over. ${score(current)}`;
  }
  const line = (name: string) => {
    const { runs = 0, balls = 0 } = batters.find((batter) => batter.name === name) ?? {};
    return `${name} (${runs} from ${plural(balls, 'ball')})`;
  };
  return `${line(striker)} is on strike, with ${line(nonStriker)} at the other end. ${
    bowler === null
      ? 'The next over has not started, so no bowler is on yet.'
      : `${bowler} is bowling.`
  }`;
}

function partnership({ current }: Scope): string {
  const { striker, nonStriker, fallOfWickets, score: at } = current;
  if (striker === null || nonStriker === null) {
    return `There is no partnership right now, because the innings is over. ${score(current)}`;
  }
  const last = fallOfWickets.at(-1);
  const runs = at.runs - (last?.runs ?? 0);
  const balls = at.legalBalls - (last ? ballsOf(last.overs) : 0);
  return `${striker} and ${nonStriker} have added ${plural(runs, 'run')} together, extras included, from ${plural(balls, 'legal ball')}.`;
}

function lastWicket({ lookup, facts, asked, team }: Scope): string {
  const chosen = lookup.innings !== null || team !== null;
  const innings = chosen
    ? asked
    : facts.innings.findLast(({ fallOfWickets }) => fallOfWickets.length > 0);
  const fall = innings?.fallOfWickets.at(-1);
  const batter = innings?.batters.find(({ name }) => name === fall?.player);
  if (!innings || !fall || !batter) return `No wicket has fallen yet. ${score(asked)}`;
  return `The last wicket was ${batter.name} for ${plural(batter.runs, 'run')}, ${howOut(batter)}. ${innings.battingTeam.name} were ${fall.runs}/${fall.wicket} after ${oversText(fall.overs)}.`;
}

function wickets({ asked }: Scope): string {
  const { fallOfWickets: falls, battingTeam } = asked;
  if (falls.length === 0) return `${battingTeam.name} have not lost a wicket. ${score(asked)}`;
  const each = falls.map(({ player: name, runs, wicket }) => `${name} at ${runs}/${wicket}`);
  return `${battingTeam.name} have lost ${plural(falls.length, 'wicket')}: ${list(each)}.`;
}

function boundaries(scope: Scope): string {
  const rows = battersOf(scope);
  const fours = rows.reduce((sum, row) => sum + row.fours, 0);
  const sixes = rows.reduce((sum, row) => sum + row.sixes, 0);
  return `Boundaries ${where(scope)}: ${plural(fours, 'four')} and ${plural(sixes, 'six', 'sixes')}.`;
}

function extras({ asked }: Scope): string {
  const { wides, noBalls, byes, legByes, total: all } = asked.extras;
  if (all === 0) return `${asked.battingTeam.name} have not received any extras.`;
  const kinds = [
    [wides, 'wides'],
    [noBalls, 'no-balls'],
    [byes, 'byes'],
    [legByes, 'leg byes'],
  ] as const;
  const each = kinds.filter(([runs]) => runs > 0).map(([runs, kind]) => `${runs} from ${kind}`);
  return `${asked.battingTeam.name} have received ${plural(all, 'extra run')}: ${list(each)}.`;
}

interface Over {
  readonly number: number;
  readonly runs: number;
  readonly wickets: number;
  readonly bowler: string;
  readonly finished: boolean;
}

function oversOf({ balls }: MatchFacts, { innings }: InningsScorecard): Over[] {
  const groups = Map.groupBy(
    balls.filter((ball) => ball.innings === innings),
    ({ over }) => over,
  );
  return [...groups].map(([number, group]) => {
    const last = group.at(-1);
    return {
      number,
      runs: group.reduce((sum, ball) => sum + ball.runs, 0),
      wickets: group.filter(({ wicket }) => wicket !== null).length,
      bowler: last?.bowler ?? '',
      finished: last !== undefined && closesOver(last),
    };
  });
}

function describeOver({ number, runs, wickets: out, bowler, finished }: Over): string {
  return `Over ${number}, bowled by ${bowler}, ${finished ? 'brought' : 'has brought'} ${plural(runs, 'run')} and ${plural(out, 'wicket')}${finished ? '' : ' so far'}.`;
}

function over({ facts, lookup, asked }: Scope): string | null {
  const { over: number } = lookup;
  if (number === null) return null;
  if (number < 1 || number > MAX_OVERS) return `An innings has only ${MAX_OVERS} overs.`;
  const found = oversOf(facts, asked).find((candidate) => candidate.number === number);
  const batting = `${asked.battingTeam.name} batting.`;
  if (found) return `${describeOver(found)} That is with ${batting}`;
  return `Over ${number} ${asked.complete ? 'was not bowled' : 'has not been bowled yet'} with ${batting}`;
}

function bestOver(scope: Scope): string {
  const overs = scope.batting.flatMap((innings) =>
    oversOf(scope.facts, innings).map((row) => ({ ...row, team: innings.battingTeam.name })),
  );
  const top = leaders(overs, ({ runs }) => runs);
  const each = top.map((row) => `over ${row.number} of ${row.team}, bowled by ${row.bowler}`);
  return `Most runs in one over ${where(scope)}: ${top[0]?.runs ?? 0}, in ${list(each)}.`;
}

function lastBall({ facts, current }: Scope): string {
  const ball = facts.balls.at(-1);
  if (!ball) return NOT_STARTED;
  const { extra, wicket, runs, bowler, striker } = ball;
  const what = extra
    ? `${extra.kind.replace('no_ball', 'no-ball').replace('_', ' ')}, ${plural(runs, 'run')}`
    : plural(runs, 'run');
  const out = wicket && current.batters.find(({ name }) => name === wicket.player);
  const ending = out ? ` Wicket: ${out.name}, ${howOut(out)}.` : '';
  return `The last ball, from ${bowler} to ${striker}: ${what}.${ending} ${score(current)}`;
}

function matchState(scope: Scope): string {
  const { facts, current } = scope;
  if (facts.result !== null) return `${facts.result}. ${facts.innings.map(score).join(' ')}`;
  return current.score.target === null
    ? `The match is still in its first innings. ${score(current)}`
    : `The match is not decided yet. ${score(current)} ${chase(scope)}`;
}

function teams({ teams: [first, second] }: MatchFacts): string {
  return `${first.name} are playing ${second.name}. ${first.name} batted first.`;
}

function squad({ facts, team }: Scope): string {
  return (team ? [team] : facts.teams)
    .map(({ name, players }) => `${name}: ${list(players)}.`)
    .join(' ');
}

const ANSWERS: Record<LookupName, (scope: Scope) => string | null> = {
  match_state: matchState,
  score: ({ asked }) => score(asked),
  run_rate: ({ asked }) =>
    `${asked.battingTeam.name} ${asked.complete ? 'scored' : 'are scoring'} at ${asked.score.runRate} runs an over. ${score(asked)}`,
  chase,
  teams: ({ facts }) => teams(facts),
  squad,
  top_scorer: topScorer,
  best_bowler: bestBowler,
  most_fours: (scope) => most(scope, 'fours', 'four'),
  most_sixes: (scope) => most(scope, 'sixes', 'six'),
  best_strike_rate: bestStrikeRate,
  best_economy: bestEconomy,
  player,
  at_crease: atCrease,
  partnership,
  last_wicket: lastWicket,
  wickets,
  boundaries,
  extras,
  over,
  this_over: ({ facts, current }) => {
    const last = oversOf(facts, current).at(-1);
    return last ? describeOver(last) : null;
  },
  last_over: ({ facts, current }) => {
    const last = oversOf(facts, current).findLast(({ finished }) => finished);
    return last ? describeOver(last) : 'No over has been completed yet in this innings.';
  },
  best_over: bestOver,
  last_ball: lastBall,
};

const NOT_STARTED = 'No ball has been bowled in this match yet.';

/** For these, "the Falcons" means the team that bowls. */
const ABOUT_BOWLING: readonly LookupName[] = ['best_bowler', 'best_economy'];

/**
 * Answers one lookup from the saved match, or returns null if it cannot be answered.
 * Every number is read or calculated here. The AI never sees or writes one.
 */
export function answerLookup(lookup: Lookup, facts: MatchFacts): string | null {
  const team = lookup.team === null ? null : findTeam(facts.teams, lookup.team);
  if (lookup.team !== null && team === null) return null;
  if (lookup.name === 'player' && findPlayer(facts.teams, lookup.player ?? '') === null)
    return null;
  const current = facts.innings.at(-1);
  if (!current) {
    if (lookup.name === 'teams') return teams(facts);
    return NOT_STARTED;
  }

  const inInnings = facts.innings.filter(
    ({ innings }) => lookup.innings === null || innings === lookup.innings,
  );
  const batting = inInnings.filter(({ battingTeam }) => !team || battingTeam.id === team.id);
  const bowling = inInnings.filter(({ bowlingTeam }) => !team || bowlingTeam.id === team.id);
  const chosen = ABOUT_BOWLING.includes(lookup.name) ? bowling : batting;
  const needsInnings = lookup.name !== 'squad' && lookup.name !== 'player';
  const asked = chosen.at(-1);
  if (!asked && needsInnings) {
    return inInnings.length === 0
      ? `The second innings has not started yet. ${score(current)}`
      : `${team?.name ?? 'This team'} have not ${chosen === bowling ? 'bowled' : 'batted'} ${lookup.innings === null ? 'yet' : `in the ${ORDINAL[lookup.innings]} innings`}.`;
  }
  return ANSWERS[lookup.name]({
    facts,
    lookup,
    team,
    current,
    asked: asked ?? current,
    batting,
    bowling,
  });
}
