import { useEffect, useState } from 'react';

/** Shows a new value only once it has lasted for `ms`. Null always takes effect at once. */
export function useDelayed<T>(value: T | null, ms: number): T | null {
  const [settled, setSettled] = useState<T | null>(null);
  useEffect(() => {
    const timer = setTimeout(
      () => {
        setSettled(value);
      },
      value === null ? 0 : ms,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);
  return value === null ? null : settled;
}
