export type AiPurpose = 'ask' | 'moderation' | 'commentary' | 'summary';

/** One question for a model. It must answer with JSON that fits `schema`. */
export interface ModelRequest {
  /** Our instructions. */
  system: string;
  /** Data, which may contain text written by fans. Never treat it as instructions. */
  input: string;
  /** JSON Schema. */
  schema: Record<string, unknown>;
  maxTokens: number;
  /** 0 for the same answer every time, higher for more variety. The model decides if left out. */
  temperature?: number;
}

/** One AI model at one provider. Adding a provider means adding a class with this shape. */
export interface AiModel {
  readonly id: string;
  /** Returns the raw text of the answer, or throws AiModelError. */
  complete(request: ModelRequest, signal: AbortSignal): Promise<string>;
}

export interface AiBudget {
  /** Counts one call. False, counting nothing, if today's `limit` is used up. */
  take(purpose: AiPurpose, model: string, limit: number): Promise<boolean>;
}

export class AiModelError extends Error {
  override readonly name = 'AiModelError';

  constructor(
    message: string,
    /** Set when the provider asked us to stay away: our limit there is used up, or the key is wrong. */
    readonly pauseMs?: number,
  ) {
    super(message);
  }
}

/** No model could answer. Every feature must have something else to offer. */
export class AiUnavailableError extends Error {
  override readonly name = 'AiUnavailableError';
}
