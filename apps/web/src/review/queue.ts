import type { DeckEntry } from './deck';

/** Each new word comes back several times in its first weeks, so a big batch turns into a debt. */
export const NEW_PER_DAY = 15;
/** With nothing else to do, a card on a short step is shown early instead of making one wait. */
const LEARN_AHEAD_MS = 20 * 60_000;

const startOfDay = (now: Date, days = 0) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

/**
 * Entries to review now, in order: short steps that are due, then the day's reviews, then new
 * words. Reviews count by the day: a card answered at 21:00 must not wait until 21:00 again.
 */
export function buildQueue(entries: Iterable<DeckEntry>, now: Date): DeckEntry[] {
  const today = startOfDay(now);
  const tomorrow = startOfDay(now, 1);
  const steps: DeckEntry[] = [];
  const reviews: DeckEntry[] = [];
  const fresh: DeckEntry[] = [];
  let introduced = 0;
  for (const entry of entries) {
    if (entry.introducedAt && entry.introducedAt >= today) introduced++;
    if (!entry.card) fresh.push(entry);
    else if (entry.card.scheduleStatus === 'review') {
      if (entry.card.dueAt < tomorrow) reviews.push(entry);
    } else if (+entry.card.dueAt <= +now + LEARN_AHEAD_MS) steps.push(entry);
  }
  const byDue = (a: DeckEntry, b: DeckEntry) => +a.card!.dueAt - +b.card!.dueAt;
  steps.sort(byDue);
  return [
    ...steps.filter((e) => e.card!.dueAt <= now),
    ...reviews.sort(byDue),
    ...fresh
      .sort((a, b) => +a.addedAt - +b.addedAt)
      .slice(0, Math.max(0, NEW_PER_DAY - introduced)),
    ...steps.filter((e) => e.card!.dueAt > now),
  ];
}
