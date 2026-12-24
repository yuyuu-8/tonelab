import { useState } from 'react';

/** State that survives leaving the page; works as plain state when storage is blocked. */
export function useStored(key: string, initial: string) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? initial;
    } catch {
      return initial;
    }
  });
  const store = (next: string) => {
    setValue(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Private mode or full storage: keep it for this visit only.
    }
  };
  return [value, store] as const;
}
