import type { InningsNumber, LeaderboardEntry, Prediction } from '@krikbuzz/shared';
import { EXACT_POINTS, type Bucket } from '@krikbuzz/shared/cricket';
import type {
  FinishedOver,
  NewPrediction,
  PredictionReader,
  PredictionScorer,
  PredictionWriter,
} from '../../application/ports.js';
import type { Pool } from './pool.js';

type PlaceRow =
  | { outcome: 'placed'; placed_run: number }
  | { outcome: 'locked' | 'duplicate' | 'too_early' | 'match_not_found' };

interface EntryRow {
  rank: number;
  user_id: string;
  name: string;
  points: number;
  scored: number;
  correct: number;
}

/**
 * Totals are added up from the predictions and never stored separately, so they
 * cannot drift apart from them.
 */
const RANKED = `
  SELECT rank() OVER (ORDER BY t.points DESC)::int AS rank, t.*
  FROM (
    SELECT p.user_id,
           COALESCE(sum(p.points), 0)::int AS points,
           count(p.points)::int AS scored,
           (count(*) FILTER (WHERE p.points = ${EXACT_POINTS}))::int AS correct
    FROM predictions p
    WHERE p.match_id = $1 AND p.status <> 'void' AND ($2::int IS NULL OR p.run = $2)
    GROUP BY p.user_id
  ) t`;

/** Overs whose last ball has been bowled, judged by the newest ball. */
const SELECT_UNSCORED = `
  WITH newest AS (
    SELECT b.run, b.innings, b.over, i.end_reason IS NOT NULL AS innings_over,
           b.score_legal_balls % 6 = 0
             AND b.extra_kind IS DISTINCT FROM 'wide'
             AND b.extra_kind IS DISTINCT FROM 'no_ball' AS complete
    FROM matches m
    JOIN balls b ON b.match_id = m.id AND b.seq = m.last_seq
    JOIN innings i ON i.match_id = b.match_id AND i.run = b.run AND i.innings = b.innings
    WHERE m.id = $1
  ), due AS (
    SELECT DISTINCT p.run, p.innings, p.over
    FROM predictions p, newest n
    WHERE p.match_id = $1 AND p.status = 'open'
      AND ((p.run, p.innings, p.over) < (n.run, n.innings, n.over)
        OR (n.complete AND (p.run, p.innings, p.over) = (n.run, n.innings, n.over))
        OR (n.innings_over AND (p.run, p.innings) = (n.run, n.innings)))
  )
  SELECT d.run, d.innings, d.over,
         (SELECT sum(b.bat_runs + COALESCE(b.extra_runs, 0))::int FROM balls b
          WHERE b.match_id = $1 AND b.run = d.run AND b.innings = d.innings
            AND b.over = d.over) AS runs
  FROM due d
  ORDER BY d.run, d.innings, d.over`;

const toEntry = (row: EntryRow): LeaderboardEntry => ({
  rank: row.rank,
  userId: row.user_id,
  name: row.name,
  points: row.points,
  scored: row.scored,
  correct: row.correct,
});

export class PostgresPredictionRepository
  implements PredictionWriter, PredictionReader, PredictionScorer
{
  constructor(private readonly pool: Pool) {}

  async place({ matchId, userId, run, innings, over, bucket }: NewPrediction) {
    const { rows } = await this.pool.query<PlaceRow>(
      'SELECT outcome, placed_run FROM place_prediction($1, $2, $3, $4::smallint, $5::smallint, $6)',
      [matchId, userId, run ?? null, innings, over, bucket],
    );
    const [row] = rows;
    if (!row) throw new Error('place_prediction returned nothing.');
    return row.outcome === 'placed'
      ? { outcome: row.outcome, run: row.placed_run }
      : { outcome: row.outcome };
  }

  async listOf(matchId: string, userId: string, fromRun: number): Promise<Prediction[]> {
    const { rows } = await this.pool.query<Prediction>(
      `SELECT run, innings, over, bucket, status, runs, points FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND run >= $3
       ORDER BY run DESC, innings DESC, over DESC`,
      [matchId, userId, fromRun],
    );
    return rows;
  }

  async top(matchId: string, run: number | null, limit: number): Promise<LeaderboardEntry[]> {
    const { rows } = await this.pool.query<EntryRow>(
      `SELECT r.*, u.name FROM (${RANKED}) r JOIN users u ON u.id = r.user_id
       ORDER BY r.rank, r.correct DESC, u.name, u.id LIMIT $3`,
      [matchId, run, limit],
    );
    return rows.map(toEntry);
  }

  async standingOf(matchId: string, userId: string): Promise<LeaderboardEntry | null> {
    const { rows } = await this.pool.query<EntryRow>(
      `SELECT r.*, u.name FROM (${RANKED}) r JOIN users u ON u.id = r.user_id
       WHERE r.user_id = $3`,
      [matchId, null, userId],
    );
    return rows[0] ? toEntry(rows[0]) : null;
  }

  async listUnscored(matchId: string): Promise<FinishedOver[]> {
    const { rows } = await this.pool.query<{
      run: number;
      innings: InningsNumber;
      over: number;
      runs: number | null;
    }>({ name: 'list-unscored', text: SELECT_UNSCORED, values: [matchId] });
    return rows;
  }

  async score(
    matchId: string,
    { run, innings, over, runs }: FinishedOver,
    points: Readonly<Record<Bucket, number>>,
  ): Promise<number> {
    const { rowCount } = await this.pool.query(
      `UPDATE predictions SET status = 'scored', runs = $5, points = ($6::jsonb ->> bucket)::smallint
       WHERE match_id = $1 AND run = $2 AND innings = $3 AND over = $4 AND status = 'open'`,
      [matchId, run, innings, over, runs, JSON.stringify(points)],
    );
    return rowCount ?? 0;
  }

  async cancel(matchId: string, { run, innings, over }: FinishedOver): Promise<void> {
    await this.pool.query(
      `UPDATE predictions SET status = 'void'
       WHERE match_id = $1 AND run = $2 AND innings = $3 AND over = $4 AND status = 'open'`,
      [matchId, run, innings, over],
    );
  }
}
