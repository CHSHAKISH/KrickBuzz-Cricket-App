import type { LiveMessage } from '@krikbuzz/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import { useMatchStore } from '../match/match-context.js';

/** How to load a list and keep it up to date. Define it outside a component, so it never changes. */
export interface LiveList<T> {
  path: string;
  read: (answer: unknown) => T[];
  /** The item in a live message, or null if the message is about something else. */
  pick: (message: LiveMessage) => T | null;
  /** Adds items to the list, which can already contain them. */
  merge: (list: readonly T[], added: readonly T[]) => T[];
}

/**
 * A list that is loaded once and then grows with the live messages. After a lost
 * connection it loads again, because these messages are not repeated like balls.
 */
export function useLiveList<T>({ path, read, pick, merge }: LiveList<T>) {
  const store = useMatchStore();
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(() => {
    setError(null);
    setAttempt((count) => count + 1);
  }, []);
  const add = useCallback(
    (item: T) => {
      setItems((list) => merge(list ?? [], [item]));
    },
    [merge],
  );

  useEffect(
    () =>
      store.follow((message) => {
        const item = pick(message);
        if (item !== null) add(item);
        else if (message.type === 'welcome') reload();
      }),
    [store, pick, add, reload],
  );
  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const loaded = read(await api(path));
        // Something newer may have arrived while we were loading, so nothing is thrown away.
        if (current) setItems((list) => merge(loaded, list ?? []));
      } catch (problem) {
        if (!current) return;
        setError(problem instanceof ApiError ? problem.message : 'Something went wrong.');
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [path, read, merge, attempt]);

  return { items, error, reload, add };
}
