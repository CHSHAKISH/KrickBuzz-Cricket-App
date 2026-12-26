import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.js';
import { ShutdownManager } from './shutdown.js';

const logger = createLogger('silent');

describe('ShutdownManager', () => {
  it('closes resources in reverse order, once, however often it is called', async () => {
    const closed: string[] = [];
    const shutdown = new ShutdownManager(logger);
    for (const name of ['database', 'http']) {
      shutdown.register(name, () => {
        closed.push(name);
        return Promise.resolve();
      });
    }

    const results = await Promise.all([shutdown.run(), shutdown.run()]);

    expect(results).toEqual([true, true]);
    expect(closed).toEqual(['http', 'database']);
  });

  it('still closes the rest when one resource fails, and reports it', async () => {
    let databaseClosed = false;
    const shutdown = new ShutdownManager(logger);
    shutdown.register('database', () => {
      databaseClosed = true;
      return Promise.resolve();
    });
    shutdown.register('http', () => Promise.reject(new Error('stuck')));

    expect(await shutdown.run()).toBe(false);
    expect(databaseClosed).toBe(true);
  });

  it('gives up after the timeout', async () => {
    const shutdown = new ShutdownManager(logger, 20);
    shutdown.register('http', () => new Promise<void>(() => undefined));

    expect(await shutdown.run()).toBe(false);
  });
});
