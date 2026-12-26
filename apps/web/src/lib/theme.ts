import { useSyncExternalStore } from 'react';
import { writeStorage } from './storage.js';

export type Theme = 'light' | 'dark';

const KEY = 'krikbuzz.theme';
const listeners = new Set<() => void>();

const current = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** The first value is set by public/theme.js, before the page is painted. */
export function useTheme(): { theme: Theme; toggle: () => void } {
  const theme = useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  }, current);
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    writeStorage(KEY, next);
    for (const listener of listeners) listener();
  };
  return { theme, toggle };
}
