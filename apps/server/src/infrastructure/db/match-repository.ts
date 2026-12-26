import type { InningsRecord, MatchReader, MatchRecord } from '../../application/ports.js';
import type { Pool } from './pool.js';

interface MatchRow {
  id: string;
  title: string;
  last_seq: number;
  current_run: number;
  innings: InningsRecord[];
}

/** One statement, so the match and its innings always belong to the same moment. */
const SELECT_MATCHES = `
  SELECT m.id, m.title, m.last_seq, m.current_run,
         COALESCE(
           json_agg(json_build_object(
             'innings', i.innings,
             'battingTeam', i.batting_team,
             'bowlingTeam', i.bowling_team,
             'target', i.target,
             'runs', i.runs,
             'wickets', i.wickets,
             'legalBalls', i.legal_balls,
             'end', i.end_reason
           ) ORDER BY i.innings) FILTER (WHERE i.innings IS NOT NULL),
           '[]'
         ) AS innings
  FROM matches m
  LEFT JOIN innings i ON i.match_id = m.id AND i.run = m.current_run
  WHERE $1::text IS NULL OR m.id = $1
  GROUP BY m.id
  ORDER BY m.id`;

const toMatch = (row: MatchRow): MatchRecord => ({
  id: row.id,
  title: row.title,
  lastSeq: row.last_seq,
  currentRun: row.current_run,
  innings: row.innings,
});

export class PostgresMatchRepository implements MatchReader {
  constructor(private readonly pool: Pool) {}

  async list(): Promise<MatchRecord[]> {
    const { rows } = await this.pool.query<MatchRow>(SELECT_MATCHES, [null]);
    return rows.map(toMatch);
  }

  async find(matchId: string): Promise<MatchRecord | null> {
    const { rows } = await this.pool.query<MatchRow>(SELECT_MATCHES, [matchId]);
    return rows[0] ? toMatch(rows[0]) : null;
  }
}
