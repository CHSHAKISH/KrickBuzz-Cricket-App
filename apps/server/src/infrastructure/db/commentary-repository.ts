import type { CommentaryWriter, LiveLine } from '../../application/ports.js';
import type { Pool } from './pool.js';

export class PostgresCommentaryRepository implements CommentaryWriter {
  constructor(private readonly pool: Pool) {}

  async save({ matchId, seq, text, model }: LiveLine): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `INSERT INTO commentary (match_id, seq, text, model) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [matchId, seq, text, model],
    );
    return rowCount === 1;
  }
}
