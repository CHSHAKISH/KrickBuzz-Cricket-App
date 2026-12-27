import { randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { AskMatch } from './application/ask-match.js';
import { AuthService } from './application/auth/auth-service.js';
import { syncAdmin } from './application/auth/sync-admin.js';
import { BallFeed } from './application/ball-feed.js';
import { Chat } from './application/chat.js';
import { Commentator } from './application/commentator.js';
import { MatchEngine } from './application/match-engine.js';
import { MatchQueries } from './application/match-queries.js';
import { Moderator } from './application/moderator.js';
import type { MessageBus } from './application/ports.js';
import { PredictionJudge } from './application/prediction-judge.js';
import { Predictions } from './application/predictions.js';
import { RateLimiter } from './application/rate-limiter.js';
import { RetentionJob } from './application/retention-job.js';
import { SimulateBalls } from './application/simulate-balls.js';
import { Simulator } from './application/simulator.js';
import { Summaries } from './application/summaries.js';
import { WicketAlerts } from './application/wicket-alerts.js';
import { loadEnv } from './config/env.js';
import { Argon2PasswordHasher } from './infrastructure/auth/argon2-hasher.js';
import { JwtTokenService } from './infrastructure/auth/jwt-token-service.js';
import { createAi } from './infrastructure/ai/create-ai.js';
import { InMemoryMessageBus } from './infrastructure/bus/in-memory-bus.js';
import { RedisMessageBus } from './infrastructure/bus/redis-bus.js';
import { PostgresAlertRepository } from './infrastructure/db/alert-repository.js';
import { PostgresAiBudget } from './infrastructure/db/ai-budget-repository.js';
import { PostgresBallRepository } from './infrastructure/db/ball-repository.js';
import { PostgresChatRepository } from './infrastructure/db/chat-repository.js';
import { PostgresCommentaryRepository } from './infrastructure/db/commentary-repository.js';
import { PostgresSimulatorLease } from './infrastructure/db/lease-repository.js';
import { PostgresMatchRepository } from './infrastructure/db/match-repository.js';
import { migrate } from './infrastructure/db/migrate.js';
import { createPool } from './infrastructure/db/pool.js';
import { PostgresPredictionRepository } from './infrastructure/db/prediction-repository.js';
import { PostgresSummaryRepository } from './infrastructure/db/summary-repository.js';
import { PostgresUserRepository } from './infrastructure/db/user-repository.js';
import { createLogger } from './infrastructure/logger.js';
import { WebPushSender } from './infrastructure/push/web-push-sender.js';
import { ShutdownManager } from './infrastructure/shutdown.js';
import { alertsRouter } from './interfaces/http/alerts.js';
import { createApp } from './interfaces/http/app.js';
import { askRouter } from './interfaces/http/ask.js';
import { authRouter } from './interfaces/http/auth.js';
import { chatRouter } from './interfaces/http/chat.js';
import { healthRouter } from './interfaces/http/health.js';
import { matchesRouter } from './interfaces/http/matches.js';
import { predictionsRouter } from './interfaces/http/predictions.js';
import { simulateRouter } from './interfaces/http/simulate.js';
import { summariesRouter } from './interfaces/http/summaries.js';
import { webApp } from './interfaces/http/web-app.js';
import { LiveHub } from './interfaces/ws/live-hub.js';

const DEMO_MATCH_ID = 'demo';

/** Same relative depth from both src/ and dist/. */
const WEB_APP_DIR = fileURLToPath(new URL('../../web/dist', import.meta.url));

/** Unpredictable, so nobody can work out the next over and cheat at predictions. */
const secureRandom = () => randomInt(2 ** 32) / 2 ** 32;

/** One server needs no Redis. Several servers use it to share balls. */
function createBus(): MessageBus {
  if (env.REDIS_URL === undefined) return new InMemoryMessageBus();
  const redis = new RedisMessageBus({ url: env.REDIS_URL, log: logger });
  redis.start();
  shutdown.register('redis', () => redis.close());
  return redis;
}

/** Composition root: the only place where concrete classes are connected. */
const env = loadEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);
const shutdown = new ShutdownManager(logger);

const pool = createPool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_SSL,
  logger,
});
shutdown.register('database', () => pool.end());

const applied = await migrate(pool);
logger.info({ applied }, 'database is up to date');

const matches = new PostgresMatchRepository(pool);
const balls = new PostgresBallRepository(pool);
const predictions = new PostgresPredictionRepository(pool);
const messages = new PostgresChatRepository(pool);
const users = new PostgresUserRepository(pool);
const passwords = new Argon2PasswordHasher();
const auth = new AuthService(users, passwords, new JwtTokenService(env.JWT_SECRET));
if (env.ADMIN_EMAIL !== undefined && env.ADMIN_PASSWORD !== undefined) {
  await syncAdmin(users, passwords, logger, {
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
  });
}
const bus = createBus();
const ai = createAi(env, new PostgresAiBudget(pool), logger);
const commentator = new Commentator(
  ai,
  new PostgresCommentaryRepository(pool),
  bus,
  () => hub.size,
  logger,
  { wicketGapMs: 60_000, sixGapMs: 4 * 60_000 },
);
const summaries = new Summaries(
  ai,
  matches,
  balls,
  new PostgresSummaryRepository(pool),
  bus,
  () => hub.size,
  logger,
);
const alerts = new WicketAlerts(
  matches,
  new PostgresAlertRepository(pool),
  new WebPushSender({ secret: env.JWT_SECRET, siteUrl: env.RENDER_EXTERNAL_URL }, logger),
  logger,
  { gapMs: 2 * 60_000, maxPhones: 1_000 },
);
shutdown.register('wicket alerts', () => alerts.settled());
const engine = new MatchEngine(DEMO_MATCH_ID, {
  // Only the server that bowls the ball reacts to it, so nothing is written or sent twice.
  publisher: {
    publish: (message) => {
      bus.publish(message);
      if (message.type !== 'ball') return;
      commentator.onBall(message);
      summaries.onBall(message);
      alerts.onBall(message);
    },
  },
  matches,
  balls,
  random: secureRandom,
  log: logger,
});
const simulator = new Simulator(engine, new PostgresSimulatorLease(pool), logger, {
  matchId: DEMO_MATCH_ID,
  holder: randomUUID(),
  // The brief allows 3 seconds at most. If a server stops just before its next ball,
  // the other one adds up to `retryMs` and a few database trips on top of this.
  intervalMs: 2_300,
  leaseTtlMs: 10_000,
  retryMs: 250,
});
shutdown.register('simulator', () => simulator.stop());

const retention = new RetentionJob(balls, messages, logger, {
  keepRuns: 12,
  keepMessages: 1_000,
  everyMs: 10 * 60_000,
});
shutdown.register('retention job', () => retention.stop());

const queries = new MatchQueries(matches, balls);
const app = createApp({
  logger,
  trustedProxies: env.TRUSTED_PROXIES,
  // In development, Vite serves the app and reloads it on every change.
  ...(env.NODE_ENV === 'production' && { webApp: webApp(WEB_APP_DIR) }),
  apiRouters: [
    healthRouter(),
    authRouter(auth, {
      perAddress: new RateLimiter({ limit: 200, windowMs: 5 * 60_000 }),
      failedLogins: new RateLimiter({ limit: 10, windowMs: 5 * 60_000 }),
    }),
    matchesRouter(queries),
    askRouter(new AskMatch(ai, queries, logger), new RateLimiter({ limit: 20, windowMs: 60_000 })),
    predictionsRouter(
      auth,
      new Predictions(matches, predictions),
      new RateLimiter({ limit: 30, windowMs: 60_000 }),
    ),
    summariesRouter(summaries),
    chatRouter(
      auth,
      // The limit of the brief: 5 messages in 10 seconds.
      new Chat(matches, new Moderator(ai, logger), messages, bus, {
        limit: 5,
        windowMs: 10_000,
        history: 50,
      }),
    ),
    alertsRouter(alerts, new RateLimiter({ limit: 20, windowMs: 60_000 })),
    simulateRouter(auth, new SimulateBalls(new Map([[DEMO_MATCH_ID, engine]]))),
  ],
});
const server = createServer(
  {
    // Cuts off clients that send a request very slowly to tie up connections.
    headersTimeout: 10_000,
    requestTimeout: 15_000,
    // Longer than a hosting proxy keeps idle connections, to avoid random 502 errors.
    keepAliveTimeout: 120_000,
  },
  app,
);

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

const feed = new BallFeed(DEMO_MATCH_ID, matches, balls, logger, {
  // Everything the retention job keeps, so replays never need the database.
  keep: 3_500,
  silenceMs: 3_000,
});
await feed.start();
shutdown.register('ball feed', () => {
  feed.stop();
  return Promise.resolve();
});

const hub = new LiveHub(new Map([[DEMO_MATCH_ID, feed]]), logger, {
  trustedProxies: env.TRUSTED_PROXIES,
  maxConnections: 1_000,
  maxPerAddress: 200,
  heartbeatMs: 25_000,
  maxBufferedBytes: 256 * 1_024,
});
const judge = new PredictionJudge(DEMO_MATCH_ID, predictions, bus, logger);
bus.subscribe((message) => {
  if (message.type === 'ball') {
    feed.receive(message);
    judge.onBall(message);
  } else {
    if (message.type === 'commentary') feed.amend(message);
    hub.broadcast(message);
  }
});
server.on('upgrade', hub.upgrade);
shutdown.register('live hub', () => hub.close());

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
  // Overs that finished while no server was running.
  void judge.scoreFinished();
  simulator.start();
  retention.start();
});
