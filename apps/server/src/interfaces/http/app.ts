import { randomUUID } from 'node:crypto';
import compression from 'compression';
import express, { type Express, type RequestHandler, type Router } from 'express';
import { pinoHttp } from 'pino-http';
import type { SerializedRequest, SerializedResponse } from 'pino';
import type { Logger } from '../../infrastructure/logger.js';
import { errorHandler, notFoundHandler } from './errors.js';
import { securityHeaders } from './security.js';

const MAX_BODY_SIZE = '16kb';

export interface AppDependencies {
  logger: Logger;
  /** Feature routers, all mounted under /api. */
  apiRouters: readonly Router[];
  /** Serves the web app at every other address. Left out in development. */
  webApp?: RequestHandler;
  /**
   * How many proxies in front of us add to X-Forwarded-For. Too high lets
   * callers fake their address; too low makes everyone look like the proxy.
   */
  trustedProxies?: number;
}

export function createApp({
  logger,
  apiRouters,
  webApp,
  trustedProxies = 0,
}: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustedProxies);
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      // Headers hold visitors' addresses, which we have no reason to keep.
      serializers: {
        req: ({ id, method, url }: SerializedRequest) => ({ id, method, url }),
        res: ({ statusCode }: SerializedResponse) => ({ statusCode }),
      },
      // The uptime monitor calls this constantly; logging it would hide real traffic.
      autoLogging: { ignore: (req) => req.url === '/api/health' },
    }),
  );
  app.use(securityHeaders());
  app.use(compression());
  app.use(express.json({ limit: MAX_BODY_SIZE }));
  for (const router of apiRouters) app.use('/api', router);
  if (webApp) app.use(webApp);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
