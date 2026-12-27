import { z } from 'zod';
import { inningsNumberSchema } from './ball.js';
import { teamSchema } from './match.js';

/**
 * The story of a finished innings. It can arrive twice: first in our own words and then,
 * a moment later, written by AI. The later one replaces the first.
 */
export const summarySchema = z.object({
  type: z.literal('summary'),
  matchId: z.string(),
  run: z.number().int().positive(),
  innings: inningsNumberSchema,
  battingTeam: teamSchema,
  text: z.string(),
  highlights: z.array(z.object({ title: z.string(), detail: z.string() })).length(3),
  byAi: z.boolean(),
});

/** Newest first. */
export const summariesResponseSchema = z.object({ summaries: z.array(summarySchema) });

export type Summary = z.infer<typeof summarySchema>;
