import type { CurrentRun } from '@krikbuzz/shared';
import { readStorage, writeStorage } from '../lib/storage.js';
import { fromCurrentRun, type MatchState } from './match-state.js';

const keyOf = (matchId: string) => `krikbuzz.match.${matchId}`;

interface Saved {
  /** When the server last sent this score, which can be long before it was saved. */
  at: number;
  current: CurrentRun;
}

/** Keeps the current run on the phone, for opening the scorecard without a network. */
export function saveMatch(matchId: string, match: MatchState, at: number): void {
  const { title, run, lastSeq, teams, balls } = match;
  const current = { matchId, title, run, lastSeq, teams, balls };
  writeStorage(keyOf(matchId), JSON.stringify({ at, current }));
}

/** Null if nothing usable is saved. The score is worked out again and checked. */
export function readSavedMatch(matchId: string): { at: number; match: MatchState } | null {
  const text = readStorage(keyOf(matchId));
  if (text === null) return null;
  try {
    const { at, current } = JSON.parse(text) as Saved;
    return { at, match: fromCurrentRun(current, null) };
  } catch {
    // Perhaps saved by an older version of the app.
    writeStorage(keyOf(matchId), null);
    return null;
  }
}
