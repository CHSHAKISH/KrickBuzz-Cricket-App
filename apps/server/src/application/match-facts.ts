import type { CurrentRun } from '@krikbuzz/shared';
import { matchResult, replayBalls, toInningsScorecard } from '@krikbuzz/shared/cricket';
import type { MatchFacts } from '../domain/ask/answer.js';
import { toTeam } from './messages.js';

/** Works out everything we know about one run from its saved balls. */
export function factsOf({ teams, balls }: Pick<CurrentRun, 'teams' | 'balls'>): MatchFacts {
  const innings = replayBalls(teams, balls);
  return {
    teams,
    balls,
    innings: innings.map((state) => toInningsScorecard(state, toTeam)),
    result: matchResult(innings[0], innings[1], (id) => toTeam(id).name),
  };
}
