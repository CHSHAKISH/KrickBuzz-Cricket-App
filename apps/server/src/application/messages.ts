import type { Ball, InningsSummary, MatchSummary, Team } from '@krikbuzz/shared';
import { isLegal, matchResult, totalRuns, toScore } from '@krikbuzz/shared/cricket';
import { lineFor } from '../domain/commentary/commentary.js';
import { squadById } from '../domain/teams.js';
import type { BallRecord, InningsRecord, MatchRecord } from './ports.js';

/** The one place that turns a saved ball into the public message, for both live and replay. */
export function toBallMessage(record: BallRecord): Ball {
  const { wicket } = record;
  const ball: Omit<Ball, 'commentary'> = {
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
  return { ...ball, commentary: record.liveLine ?? lineFor(ball) };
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
