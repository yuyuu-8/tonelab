import { DefaultScheduler, type Grade } from 'ts-fsrs';

/**
 * FSRS-6 rather than the library's default FSRS-7: the newer preset sends a word seen for the
 * first time 5 days ahead after "Good" and 54 after "Easy". FSRS-6 repeats it the same day.
 */
const createScheduler = () =>
  DefaultScheduler({
    version: 'FSRS-6',
    desiredRetention: 0.9,
    learningSteps: ['1m', '10m'],
    relearningSteps: ['10m'],
    maximumInterval: 365,
    // Spreads out cards that were added together.
    enableFuzz: true,
  });

export type Scheduler = Awaited<ReturnType<typeof createScheduler>>;
export type ReviewCard = ReturnType<Scheduler['newCard']>;
export type Outcome = ReturnType<Scheduler['review']>;
export type { Grade };

let scheduler: Promise<Scheduler> | null = null;
export const loadScheduler = () => (scheduler ??= createScheduler());

/** What each of the four answers would lead to; committing one of these keeps the shown promise. */
export function outcomes(scheduler: Scheduler, card: ReviewCard | null, now: Date): Outcome[] {
  return [...scheduler.preview({ card: card ?? scheduler.newCard({ now }), now })];
}

export interface Answer {
  id: string;
  word: string;
  /** Seeds the random spread of intervals, so a replay lands on the same days. */
  cardId: string;
  rating: Grade;
  reviewedAt: Date;
  undone: boolean;
}

/**
 * Rebuilds a card from its answers. Devices exchange answers, never cards: two answers given
 * offline on two devices both count, and every device arrives at the same card.
 */
export function replay(
  scheduler: Scheduler,
  answers: Answer[],
  since: Date | null,
): { card: ReviewCard | null; introducedAt: Date | null } {
  const counted = answers
    .filter((a) => !a.undone && (!since || a.reviewedAt > since))
    .sort((a, b) => +a.reviewedAt - +b.reviewedAt || (a.id < b.id ? -1 : 1));
  const first = counted[0];
  if (!first) return { card: null, introducedAt: null };
  let card: ReviewCard = { ...scheduler.newCard({ now: first.reviewedAt }), cardId: first.cardId };
  for (const { rating, reviewedAt } of counted)
    card = scheduler.review({ card, grade: rating, now: reviewedAt }).card;
  return { card, introducedAt: first.reviewedAt };
}
