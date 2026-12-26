import type { Score } from '../ball.js';
import type { InningsScorecard, Team } from '../match.js';
import { formatOvers, runRate, strikeRate, type InningsState } from './innings.js';

export function toScore(
  runs: number,
  wickets: number,
  legalBalls: number,
  target: number | null,
): Score {
  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: runRate(runs, legalBalls),
    target,
  };
}

/** `teamOf` turns a team id into the names shown to fans. */
export function toInningsScorecard(
  state: InningsState,
  teamOf: (id: string) => Team,
): InningsScorecard {
  const { extras } = state;
  const playing = state.end === null;
  return {
    innings: state.number,
    battingTeam: teamOf(state.battingTeam),
    bowlingTeam: teamOf(state.bowlingTeam),
    score: toScore(state.runs, state.wickets, state.legalBalls, state.target),
    complete: !playing,
    batters: state.batters.map((batter) => ({
      ...batter,
      strikeRate: strikeRate(batter.runs, batter.balls),
    })),
    bowlers: state.bowlers.map(({ name, legalBalls, maidens, runs, wickets }) => ({
      name,
      overs: formatOvers(legalBalls),
      maidens,
      runs,
      wickets,
      economy: runRate(runs, legalBalls),
    })),
    extras: {
      wides: extras.wide,
      noBalls: extras.no_ball,
      byes: extras.bye,
      legByes: extras.leg_bye,
      total: extras.wide + extras.no_ball + extras.bye + extras.leg_bye,
    },
    fallOfWickets: state.fallOfWickets.map(({ wicket, runs, legalBalls, player }) => ({
      wicket,
      runs,
      overs: formatOvers(legalBalls),
      player,
    })),
    striker: playing ? state.striker : null,
    nonStriker: playing ? state.nonStriker : null,
    bowler: playing ? state.bowler : null,
  };
}
