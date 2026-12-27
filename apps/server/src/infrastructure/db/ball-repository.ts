import type { DismissalKind, ExtraKind, InningsNumber } from '@krikbuzz/shared';
import type { Wicket } from '@krikbuzz/shared/cricket';
import type {
  BallPruner,
  BallReader,
  BallRecord,
  BallWriter,
  NewBall,
} from '../../application/ports.js';
import type { Pool } from './pool.js';

interface BallRow {
  match_id: string;
  seq: number;
  run: number;
  innings: InningsNumber;
  over: number;
  ball: number;
  striker: string;
  non_striker: string;
  bowler: string;
  bat_runs: number;
  extra_kind: ExtraKind | null;
  extra_runs: number | null;
  wicket_kind: DismissalKind | null;
  wicket_end: Wicket['end'] | null;
  fielder: string | null;
  score_runs: number;
  score_wickets: number;
  score_legal_balls: number;
  target: number | null;
  live_line: string | null;
  created_at: Date;
}

/**
 * One statement is one transaction and one round trip, which keeps balls quick
 * and saves bandwidth. If last_seq has moved on, `next` is empty and every
 * later step does nothing.
 */
const APPEND_BALL = {
  name: 'append-ball',
  text: `
  WITH next AS (
    UPDATE matches SET last_seq = last_seq + 1, current_run = $3
    WHERE id = $1 AND last_seq = $2
    RETURNING last_seq AS seq
  ), score AS (
    INSERT INTO innings (match_id, run, innings, batting_team, bowling_team, target,
                         runs, wickets, legal_balls, end_reason)
    SELECT $1, $3::int, $4::smallint, $18::text, $19::text, $20::int,
           $15::int, $16::smallint, $17::smallint, $21::text
    FROM next
    ON CONFLICT (match_id, run, innings) DO UPDATE
      SET runs = EXCLUDED.runs, wickets = EXCLUDED.wickets,
          legal_balls = EXCLUDED.legal_balls, end_reason = EXCLUDED.end_reason
  )
  INSERT INTO balls (match_id, seq, run, innings, over, ball, striker, non_striker, bowler,
                     bat_runs, extra_kind, extra_runs, wicket_kind, wicket_end, fielder,
                     score_runs, score_wickets, score_legal_balls)
  SELECT $1, next.seq, $3::int, $4::smallint, $5::smallint, $6::smallint, $7::text, $8::text,
         $9::text, $10::smallint, $11::text, $12::smallint, $13::text, $14::text, $22::text,
         $15::int, $16::smallint, $17::smallint
  FROM next
  RETURNING seq, created_at`,
};

const SELECT_BALLS = `
  SELECT b.*, i.target, c.text AS live_line
  FROM balls b
  JOIN innings i ON i.match_id = b.match_id AND i.run = b.run AND i.innings = b.innings
  LEFT JOIN commentary c ON c.match_id = b.match_id AND c.seq = b.seq`;

function toBall(row: BallRow): BallRecord {
  return {
    matchId: row.match_id,
    seq: row.seq,
    run: row.run,
    innings: row.innings,
    over: row.over,
    ball: row.ball,
    striker: row.striker,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    batRuns: row.bat_runs,
    extra:
      row.extra_kind && row.extra_runs !== null
        ? { kind: row.extra_kind, runs: row.extra_runs }
        : null,
    wicket:
      row.wicket_kind && row.wicket_end
        ? { kind: row.wicket_kind, end: row.wicket_end, fielder: row.fielder }
        : null,
    scoreRuns: row.score_runs,
    scoreWickets: row.score_wickets,
    scoreLegalBalls: row.score_legal_balls,
    target: row.target,
    liveLine: row.live_line,
    at: row.created_at,
  };
}

export class PostgresBallRepository implements BallReader, BallWriter, BallPruner {
  constructor(private readonly pool: Pool) {}

  async append(ball: NewBall, expectedLastSeq: number): Promise<{ seq: number; at: Date } | null> {
    const { rows } = await this.pool.query<{ seq: number; created_at: Date }>({
      ...APPEND_BALL,
      values: [
        ball.matchId,
        expectedLastSeq,
        ball.run,
        ball.innings,
        ball.over,
        ball.ball,
        ball.striker,
        ball.nonStriker,
        ball.bowler,
        ball.batRuns,
        ball.extra?.kind ?? null,
        ball.extra?.runs ?? null,
        ball.wicket?.kind ?? null,
        ball.wicket?.end ?? null,
        ball.scoreRuns,
        ball.scoreWickets,
        ball.scoreLegalBalls,
        ball.battingTeam,
        ball.bowlingTeam,
        ball.target,
        ball.end,
        ball.wicket?.fielder ?? null,
      ],
    });
    return rows[0] ? { seq: rows[0].seq, at: rows[0].created_at } : null;
  }

  async listSince(matchId: string, since: number, limit?: number): Promise<BallRecord[]> {
    const { rows } = await this.pool.query<BallRow>(
      `${SELECT_BALLS} WHERE b.match_id = $1 AND b.seq > $2 ORDER BY b.seq LIMIT $3`,
      [matchId, since, limit ?? null],
    );
    return rows.map(toBall);
  }

  async listRun(matchId: string, run: number): Promise<BallRecord[]> {
    const { rows } = await this.pool.query<BallRow>(
      `${SELECT_BALLS} WHERE b.match_id = $1 AND b.run = $2 ORDER BY b.seq`,
      [matchId, run],
    );
    return rows.map(toBall);
  }

  async deleteOldRuns(keepRuns: number): Promise<number> {
    const { rowCount } = await this.pool.query(
      `DELETE FROM balls b USING matches m
       WHERE b.match_id = m.id AND b.run <= m.current_run - $1::int`,
      [keepRuns],
    );
    return rowCount ?? 0;
  }
}
