import type { MyPredictions } from '@krikbuzz/shared';
import { createContext, use, useSyncExternalStore, type ReactNode } from 'react';
import type { PredictionStore } from './prediction-store.js';

const PredictionContext = createContext<PredictionStore | null>(null);

export function PredictionProvider({
  store,
  children,
}: {
  store: PredictionStore;
  children: ReactNode;
}) {
  return <PredictionContext value={store}>{children}</PredictionContext>;
}

/** The logged-in fan's predictions, and a way to add one. */
export function usePredictions(): { mine: MyPredictions | null; place: PredictionStore['place'] } {
  const store = use(PredictionContext);
  if (!store) throw new Error('usePredictions needs a PredictionProvider above it.');
  const mine = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return { mine, place: (over, bucket) => store.place(over, bucket) };
}
