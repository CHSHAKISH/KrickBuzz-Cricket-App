import { z } from 'zod';
import { inningsNumberSchema } from './ball.js';
import { BUCKETS } from './cricket/prediction.js';

const count = z.number().int().nonnegative();
const run = z.number().int().positive().max(2_147_483_647);
const over = z.number().int().min(1).max(20);

export const bucketSchema = z.enum(BUCKETS);

export const predictSchema = z.object({
  innings: inningsNumberSchema,
  /** Counted from 1, like `over` in a ball. */
  over,
  bucket: bucketSchema,
  /**
   * Which run of the endless match is meant: the current one if left out. Our app sends it,
   * because the first over of a run can only be predicted while the last run is still on.
   */
  run: run.optional(),
});

export const predictionSchema = z.object({
  run,
  innings: inningsNumberSchema,
  over,
  bucket: bucketSchema,
  /** `void` means the innings ended before this over was bowled. */
  status: z.enum(['open', 'scored', 'void']),
  /** What the over brought, and the points for it; null unless scored. */
  runs: count.nullable(),
  points: count.nullable(),
});

export const leaderboardEntrySchema = z.object({
  /** Fans with equal points share a rank. */
  rank: z.number().int().positive(),
  userId: z.string(),
  name: z.string(),
  points: count,
  /** Overs scored so far, and how many of them were exactly right. */
  scored: count,
  correct: count,
});

/** `overall` counts every run so far; `run` only the one being played. */
export const leaderboardScopeSchema = z.enum(['overall', 'run']).default('overall');

export const leaderboardSchema = z.object({
  matchId: z.string(),
  scope: z.enum(['overall', 'run']),
  leaderboard: z.array(leaderboardEntrySchema),
});

export const predictionResponseSchema = z.object({ prediction: predictionSchema });

/** One fan's own page: this run and the next, newest over first, and their overall place. */
export const myPredictionsSchema = z.object({
  predictions: z.array(predictionSchema),
  /** Null before the first prediction. */
  standing: leaderboardEntrySchema.nullable(),
});

/** Sent to every fan when an over that somebody predicted has been scored. */
export const leaderboardMessageSchema = z.object({
  type: z.literal('leaderboard'),
  matchId: z.string(),
  run,
  innings: inningsNumberSchema,
  over,
  runs: count,
  bucket: bucketSchema,
  /** The overall top ten. */
  leaderboard: z.array(leaderboardEntrySchema).max(10),
});

export type PredictInput = z.infer<typeof predictSchema>;
export type Prediction = z.infer<typeof predictionSchema>;
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;
export type LeaderboardScope = z.infer<typeof leaderboardScopeSchema>;
export type Leaderboard = z.infer<typeof leaderboardSchema>;
export type MyPredictions = z.infer<typeof myPredictionsSchema>;
export type LeaderboardMessage = z.infer<typeof leaderboardMessageSchema>;
