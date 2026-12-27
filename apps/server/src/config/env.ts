import { emailSchema } from '@krikbuzz/shared';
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
  /** Proxies in front of the server; see createApp. */
  TRUSTED_PROXIES: z.coerce.number().int().min(0).max(5).default(0),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Encrypts and checks the database connection. Always on in production unless turned off. */
  DATABASE_SSL: z.preprocess(blankAsUndefined, z.enum(['verify', 'off']).optional()),
  REDIS_URL: z.preprocess(blankAsUndefined, z.url({ protocol: /^rediss?$/ }).optional()),
  /** Signs login tokens. Changing it logs everyone out. */
  JWT_SECRET: z.string().min(32),
  /** Our public address. Render sets it by itself; elsewhere only push services see it. */
  RENDER_EXTERNAL_URL: z.preprocess(
    blankAsUndefined,
    z.url({ protocol: /^https$/ }).default('https://example.com'),
  ),
  /** Set both to create the admin account; leave both out to have none. */
  ADMIN_EMAIL: z.preprocess(blankAsUndefined, emailSchema.optional()),
  ADMIN_PASSWORD: z.preprocess(blankAsUndefined, z.string().min(12).max(128).optional()),
  /** Without keys the match runs as usual, with ready-made text instead of live AI. */
  GEMINI_API_KEY: z.preprocess(blankAsUndefined, z.string().trim().min(20).optional()),
  GROQ_API_KEY: z.preprocess(blankAsUndefined, z.string().trim().min(20).optional()),
});

const checkedSchema = envSchema.superRefine((env, context) => {
  if ((env.ADMIN_EMAIL === undefined) !== (env.ADMIN_PASSWORD === undefined)) {
    context.addIssue({
      code: 'custom',
      path: ['ADMIN_EMAIL'],
      message: 'Set ADMIN_EMAIL and ADMIN_PASSWORD together, or neither',
    });
  }
  if (env.NODE_ENV !== 'production') return;
  for (const name of ['JWT_SECRET', 'ADMIN_PASSWORD'] as const) {
    if (env[name]?.startsWith(DEV_ONLY)) {
      context.addIssue({
        code: 'custom',
        path: [name],
        message: 'The example value cannot be used in production',
      });
    }
  }
});

const deployableSchema = checkedSchema.transform((env) => ({
  ...env,
  DATABASE_SSL: env.DATABASE_SSL ?? (env.NODE_ENV === 'production' ? 'verify' : 'off'),
}));

export type Env = Readonly<z.infer<typeof deployableSchema>>;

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
