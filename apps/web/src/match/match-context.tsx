import { createContext, use, useSyncExternalStore, type ReactNode } from 'react';
import type { MatchSnapshot, MatchStore } from './match-store.js';

const MatchContext = createContext<MatchStore | null>(null);

export function MatchProvider({ store, children }: { store: MatchStore; children: ReactNode }) {
  return <MatchContext value={store}>{children}</MatchContext>;
}

/** The live match, and a way to load it again. The component redraws on every change. */
export function useMatch(): MatchSnapshot & { reload: () => void } {
  const store = use(MatchContext);
  if (!store) throw new Error('useMatch needs a MatchProvider above it.');
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return { ...snapshot, reload: () => void store.load() };
}
