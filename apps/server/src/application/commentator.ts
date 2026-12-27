import type { Ball } from '@krikbuzz/shared';
import { z } from 'zod';
import { examplesFor } from '../domain/commentary/commentary.js';
import { factsOf, problemWithLiveLine } from '../domain/commentary/live-line.js';
import type { Ai } from './ai/ai.js';
import { AiUnavailableError } from './ai/ports.js';
import type { CommentaryWriter, Log, MessagePublisher } from './ports.js';

const SYSTEM = `You are a television cricket commentator at a big moment. Say one line about this ball.
Sound like speech: excited, present tense, short sentences, never a dry report. Two short
sentences are often better than one long one. Between 25 and 100 characters, ending with . or !
Use the names exactly as given. You may use the score exactly as given, or leave it out.
Say only what the facts say. No other numbers, also not as words. Never mention where the ball
went, the shot, the kind of delivery, the crowd, milestones, or anything before or after this
ball. Never "he", "she", "his" or "her".
The examples show the style. Write something new and do not repeat their wording.`;

const answerSchema = z.object({ line: z.string() });

export interface CommentatorOptions {
  /** Shortest time between two live lines, so the free calls last all day. */
  wicketGapMs: number;
  sixGapMs: number;
  now?: () => number;
}

/**
 * Replaces the ready-made line of a big moment with one written for it. The ball has
 * already gone out with its ready-made line, so when this fails nobody notices.
 */
export class Commentator {
  private busy = false;
  private lastAt = -Infinity;
  private readonly now: () => number;

  constructor(
    private readonly ai: Pick<Ai, 'ask'>,
    private readonly lines: CommentaryWriter,
    private readonly publisher: MessagePublisher,
    /** How many fans are watching. Without any, a free call would be wasted. */
    private readonly audience: () => number,
    private readonly log: Log,
    private readonly options: CommentatorOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  /** Never throws, and returns before the AI has answered. */
  onBall(ball: Ball): void {
    if (this.busy || !this.isWorthIt(ball) || this.audience() === 0) return;
    this.lastAt = this.now();
    this.busy = true;
    this.write(ball)
      .catch((err: unknown) => {
        if (err instanceof AiUnavailableError) return;
        this.log.error({ err, seq: ball.seq }, 'could not add live commentary');
      })
      .finally(() => {
        this.busy = false;
      });
  }

  private isWorthIt(ball: Ball): boolean {
    const waited = this.now() - this.lastAt;
    if (ball.wicket) return waited >= this.options.wicketGapMs;
    return ball.batRuns === 6 && ball.extra === null && waited >= this.options.sixGapMs;
  }

  private async write(ball: Ball): Promise<void> {
    const { matchId, seq } = ball;
    const { value, model } = await this.ai.ask('commentary', {
      system: SYSTEM,
      input: JSON.stringify({ facts: factsOf(ball), examples: examplesFor(ball) }),
      schema: answerSchema,
      maxTokens: 400,
      // Later than this, fans have moved on to other balls.
      timeoutMs: 6_000,
    });
    const text = value.line.trim().replaceAll('’', "'");
    const problem = problemWithLiveLine(text, ball);
    if (problem !== null) {
      this.log.info({ seq, model, problem }, 'kept the ready-made line');
      return;
    }
    // Saved first, like a ball, so a fan who reloads sees the same line.
    if (!(await this.lines.save({ matchId, seq, text, model }))) return;
    this.publisher.publish({ type: 'commentary', matchId, seq, text });
  }
}
