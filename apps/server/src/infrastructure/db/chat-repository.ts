import type { ChatMessage } from '@krikbuzz/shared';
import type { ChatPruner, ChatRepository } from '../../application/ports.js';
import type { Pool } from './pool.js';

interface MessageRow {
  /** Postgres sends big numbers as text. */
  id: string;
  user_id: string;
  name: string;
  text: string;
  created_at: Date;
}

/**
 * Locks this fan's row, so attempts at the same moment are counted one after the other,
 * also when they reach different servers. A refused attempt is not counted.
 */
const COUNT_ATTEMPT = `
  INSERT INTO chat_attempts AS a (user_id, times) VALUES ($1, ARRAY[clock_timestamp()])
  ON CONFLICT (user_id) DO UPDATE
    SET times = ARRAY(SELECT t FROM unnest(a.times) t WHERE t > clock_timestamp() - $3::interval)
                || clock_timestamp()
    WHERE (SELECT count(*) FROM unnest(a.times) t
           WHERE t > clock_timestamp() - $3::interval) < $2`;

export class PostgresChatRepository implements ChatRepository, ChatPruner {
  constructor(private readonly pool: Pool) {}

  async countAttempt(userId: string, limit: number, windowMs: number): Promise<number> {
    const interval = `${windowMs} milliseconds`;
    const { rowCount } = await this.pool.query(COUNT_ATTEMPT, [userId, limit, interval]);
    if (rowCount === 1) return 0;
    const { rows } = await this.pool.query<{ wait: number }>(
      `SELECT (extract(epoch FROM min(t) + $2::interval - clock_timestamp()) * 1000)::float8 AS wait
       FROM chat_attempts, unnest(times) t
       WHERE user_id = $1 AND t > clock_timestamp() - $2::interval`,
      [userId, interval],
    );
    // The wait may have ended between the two statements. Refused is still refused.
    return Math.max(rows[0]?.wait ?? 1, 1);
  }

  async save(matchId: string, userId: string, text: string): Promise<{ id: number; at: Date }> {
    const { rows } = await this.pool.query<{ id: string; created_at: Date }>(
      `INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3)
       RETURNING id, created_at`,
      [matchId, userId, text],
    );
    const [row] = rows;
    if (!row) throw new Error('The message was not saved.');
    return { id: Number(row.id), at: row.created_at };
  }

  async newest(matchId: string, limit: number): Promise<ChatMessage[]> {
    const { rows } = await this.pool.query<MessageRow>(
      `SELECT c.id, c.user_id, u.name, c.text, c.created_at
       FROM chat_messages c JOIN users u ON u.id = c.user_id
       WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT $2`,
      [matchId, limit],
    );
    return rows.reverse().map((row) => ({
      type: 'chat',
      matchId,
      id: Number(row.id),
      user: { id: row.user_id, name: row.name },
      text: row.text,
      at: row.created_at.toISOString(),
    }));
  }

  async deleteOldMessages(keep: number): Promise<number> {
    const { rowCount } = await this.pool.query(
      `DELETE FROM chat_messages c USING matches m
       WHERE c.match_id = m.id
         AND c.id <= (SELECT o.id FROM chat_messages o WHERE o.match_id = m.id
                      ORDER BY o.id DESC OFFSET $1 LIMIT 1)`,
      [keep],
    );
    return rowCount ?? 0;
  }
}
