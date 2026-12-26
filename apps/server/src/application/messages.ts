import type { Ball, InningsSummary, MatchSummary, Score, Team } from '@krikbuzz/shared';
import { isLegal, totalRuns } from '../domain/delivery.js';
import { formatOvers, runRate } from '../domain/innings.js';
import { matchResult } from '../domain/result.js';
import { squadById } from '../domain/teams.js';
import type { BallRecord, InningsRecord, MatchRecord } from './ports.js';

export function toScore(
  runs: number,
  wickets: number,
  legalBalls: number,
  target: number | null,
): Score {
  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: runRate(runs, legalBalls),
    target,
  };
}

/** The one place that turns a saved ball into the public message, for both live and replay. */
export function toBallMessage(record: BallRecord): Ball {
  const { wicket } = record;
  return {
    type: 'ball',
    matchId: record.matchId,
    seq: record.seq,
    run: record.run,
    innings: record.innings,
    over: record.over,
    ball: record.ball,
    legal: isLegal(record),
    striker: record.striker,
    nonStriker: record.nonStriker,
    bowler: record.bowler,
    runs: totalRuns(record),
    batRuns: record.batRuns,
    extra: record.extra,
    wicket: wicket && {
      kind: wicket.kind,
      player: wicket.end === 'striker' ? record.striker : record.nonStriker,
      fielder: wicket.fielder,
    },
    score: toScore(record.scoreRuns, record.scoreWickets, record.scoreLegalBalls, record.target),
    at: record.at.toISOString(),
  };
}

export function toTeam(id: string): Team {
  const { name, shortName } = squadById(id);
  return { id, name, shortName };
}

function toInningsSummary(record: InningsRecord): InningsSummary {
  return {
    innings: record.innings,
    battingTeam: toTeam(record.battingTeam),
    bowlingTeam: toTeam(record.bowlingTeam),
    score: toScore(record.runs, record.wickets, record.legalBalls, record.target),
    complete: record.end !== null,
  };
}

export function toMatchSummary(record: MatchRecord): MatchSummary {
  const [first, second] = record.innings;
  return {
    id: record.id,
    title: record.title,
    status: 'live',
    run: record.currentRun,
    lastSeq: record.lastSeq,
    innings: record.innings.map(toInningsSummary),
    result: matchResult(first, second, (id) => squadById(id).name),
  };
}
