import type { Ball, InningsNumber, Summary } from '@krikbuzz/shared';
import { MAX_OVERS, BALLS_PER_OVER, MAX_WICKETS } from '@krikbuzz/shared/cricket';
import { z } from 'zod';
import { problemWithText } from '../domain/summary/check-text.js';
import { factsAbout, overview, type Fact } from '../domain/summary/highlights.js';
import type { Ai } from './ai/ai.js';
import { AiUnavailableError } from './ai/ports.js';
import { AppError } from './errors.js';
import { factsOf } from './match-facts.js';
import { toBallMessage, toTeam } from './messages.js';
import type {
  BallReader,
  Log,
  MatchReader,
  MessagePublisher,
  SavedSummary,
  SummaryRepository,
} from './ports.js';
import { lineupsFor } from './replay.js';

const HIGHLIGHTS = 3;
/** Two whole matches. */
const LISTED = 4;

const SYSTEM = `You write for a cricket app. An innings has just finished. You get its facts.
opening: one lively sentence, 40 to 150 characters, that says what kind of innings it was.
highlights: the ${HIGHLIGHTS} facts that tell the story best. Give the id of each fact and a headline
for it, 15 to 60 characters, like a newspaper: "Talonji tears through the batting".
Each fact is printed under its headline, so never repeat its numbers.
An expensive over is good for the batters and bad for the bowler, so do not praise the bowler.
Examples of headlines: "Raindrop leads from the front", "Driftwal runs through the batting",
"A partnership that built the innings", "The over that got away".
Rules for every sentence: write whole, correct sentences and copy names exactly. No numbers, not even as words such as "two" or "first". Do not say
who won or lost, or when something happened. Only the second innings is a chase. Use only names from that fact or the two teams. Never "he", "she", "his" or
"her". Do not mention shots, kinds of bowling, the crowd, the weather, records or anything
else that is not in the facts.`;

interface FinishedInnings {
  readonly facts: readonly Fact[];
  readonly overview: string;
  readonly teams: readonly string[];
  readonly chasing: boolean;
}

type Story = Pick<SavedSummary, 'text' | 'highlights' | 'model'>;

/** True for the ball that ends an innings. */
const endsInnings = ({ score }: Ball) =>
  score.wickets === MAX_WICKETS ||
  score.legalBalls === MAX_OVERS * BALLS_PER_OVER ||
  (score.target !== null && score.runs >= score.target);

/**
 * Tells the story of each finished innings with three highlights. Our own version is saved at
 * once, so there is always one. The AI then picks the best highlights and writes headlines,
 * while every number still comes from our code.
 */
export class Summaries {
  /** Innings the AI was already asked about, so a failure is not repeated on every visit. */
  private readonly asked = new Set<string>();

  constructor(
    private readonly ai: Pick<Ai, 'ask'>,
    private readonly matches: MatchReader,
    private readonly balls: BallReader,
    private readonly saved: SummaryRepository,
    private readonly publisher: MessagePublisher,
    /** How many fans are watching. Without any, the free AI call waits for a visitor. */
    private readonly audience: () => number,
    private readonly log: Log,
  ) {}

  /** Never throws, and never holds up the match. */
  onBall(ball: Ball): void {
    if (!endsInnings(ball)) return;
    const { matchId, run, innings } = ball;
    this.inBackground(async () => {
      const summary = await this.create(matchId, run, innings);
      if (summary && this.audience() > 0) await this.improve(summary);
    });
  }

  /** The newest summaries, newest first. */
  async list(matchId: string): Promise<Summary[]> {
    const match = await this.matches.find(matchId);
    if (!match) throw new AppError('not_found', 'MATCH_NOT_FOUND', 'This match does not exist.');

    let summaries = await this.saved.newest(matchId, LISTED);
    // A server that stopped at the wrong moment may have left one out.
    const missing = match.innings.filter(
      ({ end, innings }) =>
        end !== null &&
        !summaries.some((known) => known.run === match.currentRun && known.innings === innings),
    );
    for (const { innings } of missing) await this.create(matchId, match.currentRun, innings);
    if (missing.length > 0) summaries = await this.saved.newest(matchId, LISTED);

    const [newest] = summaries;
    if (newest?.model === null) this.inBackground(() => this.improve(newest));
    return summaries.map(toMessage);
  }

  private async create(
    matchId: string,
    run: number,
    innings: InningsNumber,
  ): Promise<SavedSummary | null> {
    const finished = await this.load(matchId, run, innings);
    if (!finished) return null;
    const summary = { matchId, run, innings, ...inOurWords(finished) };
    if (!(await this.saved.add(summary))) return null;
    this.publisher.publish(toMessage(summary));
    return summary;
  }

  private async improve({ matchId, run, innings }: SavedSummary): Promise<void> {
    const key = `${matchId} ${run} ${innings}`;
    if (this.asked.has(key)) return;
    this.asked.add(key);
    const finished = await this.load(matchId, run, innings);
    if (!finished) return;
    const story = await this.write(finished);
    if (!story) return;
    const summary = { matchId, run, innings, ...story };
    if (await this.saved.replace(summary)) this.publisher.publish(toMessage(summary));
  }

  private async write({
    facts,
    overview: plain,
    teams,
    chasing,
  }: FinishedInnings): Promise<Story | null> {
    const ids = facts.map(({ id }) => id) as [string, ...string[]];
    const { value, model } = await this.ai.ask('summary', {
      system: SYSTEM,
      input: JSON.stringify({
        // Shown the target, the AI liked to call the first innings a chase.
        innings: chasing
          ? plain
          : `${plain.split('. ')[0] ?? ''}. This was the first innings, so there was no chase.`,
        facts: facts.map(({ id, detail }) => ({ id, fact: detail })),
      }),
      schema: z.object({
        opening: z.string(),
        highlights: z.array(z.object({ id: z.enum(ids), headline: z.string() })),
      }),
      maxTokens: 900,
      timeoutMs: 12_000,
    });

    const problems: string[] = [];
    const accept = (text: string, names: readonly string[], min: number, max: number) => {
      const problem = problemWithText(text, [...names, ...teams], { min, max, chasing });
      if (problem !== null) problems.push(problem);
      return problem === null;
    };
    const chosen = new Map<string, Fact>();
    for (const { id, headline } of value.highlights) {
      const fact = facts.find((candidate) => candidate.id === id);
      const title = tidy(headline).replace(/\.$/, '');
      if (!fact || chosen.has(id) || chosen.size === HIGHLIGHTS) continue;
      // The AI chose this fact well, even if we have to use our own headline.
      chosen.set(id, accept(title, fact.names, 10, 80) ? { ...fact, title } : fact);
    }
    for (const fact of facts) {
      if (chosen.size < HIGHLIGHTS && !chosen.has(fact.id)) chosen.set(fact.id, fact);
    }
    const opening = tidy(value.opening);
    const names = facts.flatMap((fact) => fact.names);
    const text = accept(opening, names, 25, 200)
      ? `${opening}${/[.!]$/.test(opening) ? '' : '.'} ${plain}`
      : plain;
    if (problems.length > 0) this.log.info({ model, problems }, 'changed parts of a summary');
    return { text, highlights: [...chosen.values()].map(toHighlight), model };
  }

  private async load(
    matchId: string,
    run: number,
    innings: InningsNumber,
  ): Promise<FinishedInnings | null> {
    const balls = (await this.balls.listRun(matchId, run)).map(toBallMessage);
    const facts = factsOf({ teams: lineupsFor(run), balls });
    const scorecard = facts.innings.find((candidate) => candidate.innings === innings);
    // The balls of an old match may have been cleaned up already.
    if (!scorecard?.complete) return null;
    return {
      facts: factsAbout(
        scorecard,
        balls.filter((ball) => ball.innings === innings),
      ),
      overview: overview(scorecard, innings === 2 ? facts.result : null),
      teams: facts.teams.map(({ name }) => name),
      chasing: innings === 2,
    };
  }

  private inBackground(work: () => Promise<void>): void {
    work().catch((err: unknown) => {
      if (!(err instanceof AiUnavailableError))
        this.log.error({ err }, 'could not write a summary');
    });
  }
}

/** Models like special signs for an apostrophe or a hyphen. */
const tidy = (text: string) =>
  text
    .trim()
    .replaceAll('’', "'")
    .replaceAll(/[\u2010\u2011]/g, '-')
    .replaceAll('—', '–')
    .replaceAll(/\s+/g, ' ');

const toHighlight = ({ title, detail }: Fact) => ({ title, detail });

const inOurWords = ({ facts, overview: text }: FinishedInnings): Story => ({
  text,
  highlights: facts.slice(0, HIGHLIGHTS).map(toHighlight),
  model: null,
});

function toMessage({ matchId, run, innings, text, highlights, model }: SavedSummary): Summary {
  return {
    type: 'summary',
    matchId,
    run,
    innings,
    battingTeam: toTeam(lineupsFor(run)[innings === 1 ? 0 : 1].id),
    text,
    highlights,
    byAi: model !== null,
  };
}
