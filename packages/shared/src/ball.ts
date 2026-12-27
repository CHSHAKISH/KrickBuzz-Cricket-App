import { z } from 'zod';

export const EXTRA_KINDS = ['wide', 'no_ball', 'bye', 'leg_bye'] as const;
export const DISMISSAL_KINDS = ['bowled', 'caught', 'lbw', 'run_out', 'stumped'] as const;

export const inningsNumberSchema = z.union([z.literal(1), z.literal(2)]);

const count = z.number().int().nonnegative();

/** The innings total immediately after a ball, so a client never has to add up runs itself. */
export const scoreSchema = z.object({
  runs: count,
  wickets: count.max(10),
  legalBalls: count.max(120),
  /** Cricket notation: "3.2" is three overs and two legal balls. */
  overs: z.string().regex(/^\d{1,2}\.[0-5]$/),
  runRate: z.number().nonnegative(),
  target: count.nullable(),
});

export const ballSchema = z.object({
  type: z.literal('ball'),
  matchId: z.string(),
  /** Increases by exactly 1 per ball and never resets, even when a new match run starts. */
  seq: z.number().int().positive(),
  /** Which play-through of the endless match this ball belongs to. */
  run: z.number().int().positive(),
  innings: inningsNumberSchema,
  /** Counted from 1. */
  over: z.number().int().min(1).max(20),
  /** The legal ball being attempted, 1-6. A wide shares its number with the re-bowled ball. */
  ball: z.number().int().min(1).max(6),
  legal: z.boolean(),
  striker: z.string(),
  nonStriker: z.string(),
  bowler: z.string(),
  /** Everything added to the total by this ball. */
  runs: count,
  batRuns: count,
  extra: z.object({ kind: z.enum(EXTRA_KINDS), runs: z.number().int().positive() }).nullable(),
  wicket: z
    .object({
      kind: z.enum(DISMISSAL_KINDS),
      player: z.string(),
      fielder: z.string().nullable(),
    })
    .nullable(),
  score: scoreSchema,
  /** One line about this ball, written by AI and checked against the facts of the ball. */
  commentary: z.string(),
  at: z.iso.datetime(),
});

export type ExtraKind = (typeof EXTRA_KINDS)[number];
export type DismissalKind = (typeof DISMISSAL_KINDS)[number];
export type InningsNumber = z.infer<typeof inningsNumberSchema>;
export type Score = z.infer<typeof scoreSchema>;
export type Ball = z.infer<typeof ballSchema>;
