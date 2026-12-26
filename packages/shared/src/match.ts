import { z } from 'zod';
import { ballSchema, DISMISSAL_KINDS, inningsNumberSchema, scoreSchema } from './ball.js';

const count = z.number().int().nonnegative();

export const teamSchema = z.object({ id: z.string(), name: z.string(), shortName: z.string() });

/** A team with its eleven players in batting order. */
export const lineupSchema = teamSchema.extend({ players: z.array(z.string()).length(11) });

export const inningsSummarySchema = z.object({
  innings: inningsNumberSchema,
  battingTeam: teamSchema,
  bowlingTeam: teamSchema,
  score: scoreSchema,
  complete: z.boolean(),
});

export const matchSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.literal('live'),
  run: z.number().int().positive(),
  lastSeq: count,
  innings: z.array(inningsSummarySchema).max(2),
  /** Set once the current run has finished, until the next one starts. */
  result: z.string().nullable(),
});

export const batterLineSchema = z.object({
  name: z.string(),
  runs: count,
  balls: count,
  fours: count,
  sixes: count,
  strikeRate: z.number().nonnegative(),
  dismissal: z
    .object({
      kind: z.enum(DISMISSAL_KINDS),
      bowler: z.string(),
      fielder: z.string().nullable(),
    })
    .nullable(),
});

export const bowlerLineSchema = z.object({
  name: z.string(),
  overs: z.string(),
  maidens: count,
  runs: count,
  wickets: count,
  economy: z.number().nonnegative(),
});

export const inningsScorecardSchema = inningsSummarySchema.extend({
  batters: z.array(batterLineSchema),
  bowlers: z.array(bowlerLineSchema),
  extras: z.object({
    wides: count,
    noBalls: count,
    byes: count,
    legByes: count,
    total: count,
  }),
  fallOfWickets: z.array(
    z.object({ wicket: count, runs: count, overs: z.string(), player: z.string() }),
  ),
  /** Names of the batters at the crease and the bowler; null when the innings is over. */
  striker: z.string().nullable(),
  nonStriker: z.string().nullable(),
  bowler: z.string().nullable(),
});

export const scorecardSchema = z.object({
  matchId: z.string(),
  run: z.number().int().positive(),
  lastSeq: count,
  innings: z.array(inningsScorecardSchema).max(2),
  result: z.string().nullable(),
});

export const matchesResponseSchema = z.object({ matches: z.array(matchSummarySchema) });

export const ballsResponseSchema = z.object({
  balls: z.array(ballSchema),
  /** True when older balls after `since` were already cleaned up and cannot be replayed. */
  gap: z.boolean(),
});

/** Everything needed to rebuild the current run: who plays, and every ball so far. */
export const currentRunSchema = z.object({
  matchId: z.string(),
  title: z.string(),
  run: z.number().int().positive(),
  lastSeq: count,
  /** The team that bats first comes first. */
  teams: z.tuple([lineupSchema, lineupSchema]),
  balls: z.array(ballSchema),
});

export const matchIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/, 'Invalid match id');
export const sinceSchema = z.coerce.number().int().min(0).max(2_147_483_647).default(0);

export type Team = z.infer<typeof teamSchema>;
export type Lineup = z.infer<typeof lineupSchema>;
export type CurrentRun = z.infer<typeof currentRunSchema>;
export type InningsSummary = z.infer<typeof inningsSummarySchema>;
export type MatchSummary = z.infer<typeof matchSummarySchema>;
export type InningsScorecard = z.infer<typeof inningsScorecardSchema>;
export type Scorecard = z.infer<typeof scorecardSchema>;
export type BallsResponse = z.infer<typeof ballsResponseSchema>;

/** How many balls an admin wants bowled right now; up to five overs. */
export const simulateSchema = z.object({ balls: z.number().int().min(1).max(30).default(1) });
