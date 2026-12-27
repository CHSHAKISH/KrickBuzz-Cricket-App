import type { MatchMessage } from '@krikbuzz/shared';
import type { MessageBus } from '../../application/ports.js';

/** Delivers messages inside one process. */
export class InMemoryMessageBus implements MessageBus {
  private readonly handlers = new Set<(message: MatchMessage) => void>();

  publish(message: MatchMessage): void {
    for (const handler of this.handlers) handler(message);
  }

  subscribe(handler: (message: MatchMessage) => void): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }
}
