import { createServer } from 'node:http';
import { loadEnv } from './config/env.js';
import { createLogger } from './infrastructure/logger.js';
import { ShutdownManager } from './infrastructure/shutdown.js';
import { createApp } from './interfaces/http/app.js';
import { healthRouter } from './interfaces/http/health.js';

/** Composition root: the only place where concrete classes are connected. */
const env = loadEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);
const shutdown = new ShutdownManager(logger);

const server = createServer(createApp({ logger, apiRouters: [healthRouter()] }));

shutdown.register(
  'http server',
  () =>
    new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
      server.closeIdleConnections();
    }),
);

function stop(reason: string, exitCode: number): void {
  logger.info({ reason }, 'shutting down');
  void shutdown.run().then((clean) => process.exit(clean ? exitCode : 1));
}

process.once('SIGTERM', () => {
  stop('SIGTERM', 0);
});
process.once('SIGINT', () => {
  stop('SIGINT', 0);
});
process.once('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  stop('uncaughtException', 1);
});

server.once('error', (err) => {
  logger.fatal({ err }, 'server could not start');
  process.exit(1);
});
server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'server listening');
});
