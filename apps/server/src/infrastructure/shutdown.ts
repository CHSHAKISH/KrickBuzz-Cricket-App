import type { Logger } from './logger.js';

type Close = () => Promise<void>;

/**
 * Closes resources in reverse order of registration, so whatever was
 * started last (and depends on the rest) stops first.
 */
export class ShutdownManager {
  private readonly resources: { name: string; close: Close }[] = [];
  private running: Promise<boolean> | undefined;

  constructor(
    private readonly logger: Logger,
    private readonly timeoutMs = 10_000,
  ) {}

  register(name: string, close: Close): void {
    this.resources.push({ name, close });
  }

  /** Safe to call repeatedly. Resolves to true only if everything closed cleanly in time. */
  run(): Promise<boolean> {
    this.running ??= this.closeWithinTimeout();
    return this.running;
  }

  private async closeWithinTimeout(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        this.logger.error('shutdown timed out');
        resolve(false);
      }, this.timeoutMs);
    });
    try {
      return await Promise.race([this.closeAll(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async closeAll(): Promise<boolean> {
    let clean = true;
    for (const { name, close } of this.resources.toReversed()) {
      try {
        await close();
        this.logger.info({ resource: name }, 'closed');
      } catch (err) {
        clean = false;
        this.logger.error({ err, resource: name }, 'failed to close');
      }
    }
    return clean;
  }
}
