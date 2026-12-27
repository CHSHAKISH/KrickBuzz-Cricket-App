import type { InningsNumber } from '@krikbuzz/shared';
import type { SavedSummary, SummaryRepository } from '../../application/ports.js';
import type { Pool } from './pool.js';

interface SummaryRow {
  match_id: string;
  run: number;
  innings: InningsNumber;
  text: string;
  highlights: SavedSummary['highlights'];
  model: string | null;
}

const valuesOf = ({ matchId, run, innings, text, highlights, model }: SavedSummary) => [
  matchId,
  run,
  innings,
  text,
  JSON.stringify(highlights),
  model,
];

export class PostgresSummaryRepository implements SummaryRepository {
  constructor(private readonly pool: Pool) {}

  async add(summary: SavedSummary): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `INSERT INTO innings_summaries (match_id, run, innings, text, highlights, model)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      valuesOf(summary),
    );
    return rowCount === 1;
  }

  async replace(summary: SavedSummary): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `UPDATE innings_summaries SET text = $4, highlights = $5, model = $6
       WHERE match_id = $1 AND run = $2 AND innings = $3 AND model IS NULL`,
      valuesOf(summary),
    );
    return rowCount === 1;
  }

  async newest(matchId: string, limit: number): Promise<SavedSummary[]> {
    const { rows } = await this.pool.query<SummaryRow>(
      `SELECT match_id, run, innings, text, highlights, model FROM innings_summaries
       WHERE match_id = $1 ORDER BY run DESC, innings DESC LIMIT $2`,
      [matchId, limit],
    );
    return rows.map(({ match_id: id, ...row }) => ({ matchId: id, ...row }));
  }
}
