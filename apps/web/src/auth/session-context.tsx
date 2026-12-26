import { createContext, use, useSyncExternalStore, type ReactNode } from 'react';
import type { Session, SessionStore } from './session-store.js';

const SessionContext = createContext<SessionStore | null>(null);

export function SessionProvider({ store, children }: { store: SessionStore; children: ReactNode }) {
  return <SessionContext value={store}>{children}</SessionContext>;
}

/** The logged-in fan, or null, together with the ways to change that. */
export function useSession(): { session: Session | null; store: SessionStore } {
  const store = use(SessionContext);
  if (!store) throw new Error('useSession needs a SessionProvider above it.');
  return { session: useSyncExternalStore(store.subscribe, store.getSnapshot), store };
}
