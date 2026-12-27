import { z } from 'zod';
import { ballSchema } from './ball.js';
import { chatMessageSchema } from './chat.js';
import { matchIdSchema } from './match.js';
import { leaderboardMessageSchema } from './predictions.js';
import { summarySchema } from './summary.js';

/** The query of `/ws?matchId=<id>&since=<seq>`. */
export const liveQuerySchema = z.object({
  matchId: matchIdSchema,
  /** The last ball the client has. Left out by a new client that only wants what comes next. */
  since: z.coerce.number().int().min(0).max(2_147_483_647).optional(),
});

/** Sent once, straight after connecting and before any ball. */
export const welcomeSchema = z.object({
  type: z.literal('welcome'),
  matchId: z.string(),
  lastSeq: z.number().int().nonnegative(),
  /** True when some requested balls were already cleaned up: reload the scorecard. */
  gap: z.boolean(),
  /** Lets a client work out the difference between its clock and ours. */
  serverTime: z.iso.datetime(),
});

/** A better line for a ball that was already sent. Use it in place of the `commentary` of that ball. */
export const commentaryMessageSchema = z.object({
  type: z.literal('commentary'),
  matchId: z.string(),
  seq: z.number().int().positive(),
  text: z.string(),
});

/** What servers tell each other, and what every fan of a match receives. */
export const matchMessageSchema = z.discriminatedUnion('type', [
  ballSchema,
  leaderboardMessageSchema,
  commentaryMessageSchema,
  chatMessageSchema,
  summarySchema,
]);

export const liveMessageSchema = z.discriminatedUnion('type', [
  welcomeSchema,
  ballSchema,
  leaderboardMessageSchema,
  commentaryMessageSchema,
  chatMessageSchema,
  summarySchema,
]);

export type Welcome = z.infer<typeof welcomeSchema>;
export type CommentaryMessage = z.infer<typeof commentaryMessageSchema>;
export type MatchMessage = z.infer<typeof matchMessageSchema>;
export type LiveMessage = z.infer<typeof liveMessageSchema>;
