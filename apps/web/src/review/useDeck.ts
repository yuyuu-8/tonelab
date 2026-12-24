import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { snapshot, subscribe } from './deck';
import { buildQueue } from './queue';

export const useDeck = () => useSyncExternalStore(subscribe, snapshot);

/** The deck with its queue; the clock moves on every change and on return to the page. */
export function useQueue() {
  const deck = useDeck();
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && setVisit((n) => n + 1);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  const queue = useMemo(
    () => buildQueue(deck.entries.values(), new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new visit means a new time
    [deck, visit],
  );
  return { deck, queue };
}
