import type { ChatMessage, User } from '@krikbuzz/shared';
import { AppError } from './errors.js';
import type { ChatRepository, MatchReader, MessagePublisher } from './ports.js';
import { RateLimitError } from './rate-limiter.js';

export interface ChatOptions {
  /** How many messages a fan may try to send in `windowMs`. */
  limit: number;
  windowMs: number;
  /** How many messages somebody who opens the chat gets to see. */
  history: number;
}

export class Chat {
  constructor(
    private readonly matches: MatchReader,
    private readonly messages: ChatRepository,
    private readonly publisher: MessagePublisher,
    private readonly options: ChatOptions,
  ) {}

  async send(matchId: string, user: Pick<User, 'id' | 'name'>, text: string): Promise<ChatMessage> {
    await this.requireMatch(matchId);
    const { limit, windowMs } = this.options;
    const waitMs = await this.messages.countAttempt(user.id, limit, windowMs);
    if (waitMs > 0) throw new RateLimitError(Math.ceil(waitMs / 1_000));

    const { id, at } = await this.messages.save(matchId, user.id, text);
    const message: ChatMessage = {
      type: 'chat',
      matchId,
      id,
      user: { id: user.id, name: user.name },
      text,
      at: at.toISOString(),
    };
    // Saved first, so a fan who loads the chat now cannot miss it.
    this.publisher.publish(message);
    return message;
  }

  async history(matchId: string): Promise<ChatMessage[]> {
    await this.requireMatch(matchId);
    return this.messages.newest(matchId, this.options.history);
  }

  private async requireMatch(matchId: string): Promise<void> {
    if (!(await this.matches.find(matchId))) {
      throw new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');
    }
  }
}
