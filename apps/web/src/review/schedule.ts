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
