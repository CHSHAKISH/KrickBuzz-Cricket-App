import { z } from 'zod';

const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'] as const;

/** Treats `NAME=` in an env file as "not set". */
const blankAsUndefined = (value: unknown) => (value === '' ? undefined : value);

/** Marks the public example values, which must never protect a real server. */
const DEV_ONLY = 'dev-only-';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.preprocess(blankAsUndefined, z.url({ protocol: /^rediss?$/ }).optional()),
  /** Signs login tokens. Changing it logs everyone out. */
  JWT_SECRET: z.string().min(32),
});

const deployableSchema = envSchema.refine(
  ({ NODE_ENV, JWT_SECRET }) => NODE_ENV !== 'production' || !JWT_SECRET.startsWith(DEV_ONLY),
  { path: ['JWT_SECRET'], error: 'The example secret cannot be used in production' },
);

export type Env = Readonly<z.infer<typeof envSchema>>;

/**
 * Validates settings once at start-up so a bad deployment fails immediately.
 * Errors name the setting but never repeat its value, which may be a secret.
 */
export function loadEnv(source: Record<string, string | undefined>): Env {
  const result = deployableSchema.safeParse(source);
  if (result.success) return Object.freeze(result.data);

  const problems = result.error.issues.map(
    (issue) => `  - ${issue.path.join('.')}: ${issue.message}`,
  );
  throw new Error(`Invalid environment settings:\n${problems.join('\n')}`);
}
