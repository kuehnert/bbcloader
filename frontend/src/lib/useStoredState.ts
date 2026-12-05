import { useEffect, useState } from 'react';

// Like useState, but kept in the browser, so a setting survives switching tabs and reloading the page
export function useStoredState<T extends object>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? { ...initial, ...JSON.parse(saved) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage not available */
    }
  }, [key, value]);
  const update = (patch: Partial<T>) => setValue((v) => ({ ...v, ...patch }));
  return [value, update] as const;
}
