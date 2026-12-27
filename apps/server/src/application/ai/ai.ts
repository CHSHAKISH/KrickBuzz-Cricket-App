import { z } from 'zod';
import type { Log } from '../ports.js';
import { RateLimiter, RateLimitError } from '../rate-limiter.js';
import { CircuitBreaker } from './circuit-breaker.js';
import {
  AiModelError,
  AiUnavailableError,
  type AiBudget,
  type AiModel,
  type AiPurpose,
} from './ports.js';

export interface ModelSetup {
  model: AiModel;
  perMinute: number;
  /** How many calls a day each purpose may make. A purpose left out never uses this model. */
  perDay: Partial<Record<AiPurpose, number>>;
}

export interface AiOptions {
  /** Longest wait for one model before trying the next. */
  attemptMs: number;
  now?: () => number;
}

export interface AiQuestion<T> {
  system: string;
  input: string;
  /** What a usable answer looks like. Anything else counts as a failure. */
  schema: z.ZodType<T>;
  maxTokens: number;
  /** 0 for decisions, which should not change from one call to the next. */
  temperature?: number;
  /** Longest wait in total. */
  timeoutMs: number;
}

interface Entry extends ModelSetup {
  breaker: CircuitBreaker;
}

/**
 * Asks the first model that is healthy and has calls left, and moves on to the
 * next one if it fails. Callers never know or care which model answered.
 */
export class Ai {
  private readonly entries: readonly Entry[];
  private readonly minutes: ReadonlyMap<string, RateLimiter>;

  constructor(
    /** In order of preference. */
    models: readonly ModelSetup[],
    private readonly budget: AiBudget,
    private readonly log: Log,
    private readonly options: AiOptions,
  ) {
    const clock = options.now ? { now: options.now } : {};
    this.entries = models.map((setup) => ({
      ...setup,
      breaker: new CircuitBreaker({ threshold: 3, pauseMs: 60_000, ...clock }),
    }));
    this.minutes = new Map(
      models.map(({ model, perMinute }) => [
        model.id,
        new RateLimiter({ limit: perMinute, windowMs: 60_000, ...clock }),
      ]),
    );
  }

  /** Throws AiUnavailableError if no model gave a usable answer in time. */
  async ask<T>(purpose: AiPurpose, question: AiQuestion<T>): Promise<{ value: T; model: string }> {
    const { system, input, maxTokens, temperature, timeoutMs } = question;
    const request = {
      system,
      input,
      maxTokens,
      schema: toJsonSchema(question.schema),
      ...(temperature !== undefined && { temperature }),
    };
    const deadline = AbortSignal.timeout(timeoutMs);

    for (const { model, perDay, breaker } of this.entries) {
      if (deadline.aborted) break;
      const limit = perDay[purpose] ?? 0;
      if (limit === 0 || !breaker.allows()) continue;
      if (!(await this.mayCall(purpose, model.id, limit))) continue;
      try {
        const signal = AbortSignal.any([deadline, AbortSignal.timeout(this.options.attemptMs)]);
        const text = await model.complete(request, signal);
        const value = question.schema.parse(JSON.parse(text));
        breaker.succeeded();
        return { value, model: model.id };
      } catch (err) {
        breaker.failed(err instanceof AiModelError ? err.pauseMs : undefined);
        // Only the kind of problem: the text may repeat what a fan wrote.
        this.log.warn({ purpose, model: model.id, reason: reasonOf(err) }, 'ai model failed');
      }
    }
    throw new AiUnavailableError(`No AI model could answer (${purpose}).`);
  }

  private async mayCall(purpose: AiPurpose, model: string, limit: number): Promise<boolean> {
    try {
      this.minutes.get(model)?.take(model);
      return await this.budget.take(purpose, model, limit);
    } catch (err) {
      if (!(err instanceof RateLimitError)) this.log.error({ err }, 'could not read the ai budget');
      return false;
    }
  }
}

function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  // Only names the version of the standard, and some providers refuse it.
  delete json.$schema;
  return json;
}

function reasonOf(err: unknown): string {
  if (err instanceof AiModelError) return err.message;
  if (err instanceof SyntaxError || err instanceof z.ZodError) return 'unusable answer';
  return err instanceof Error ? err.name : 'unknown';
}
