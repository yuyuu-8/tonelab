import type { Gloss, GlossLanguage } from '@tonelab/reading';
import type { WordContext } from './context';
import { isAlive, openDeck, type DeckEntry, type DeckTransaction } from './database';
import type { Answer, Outcome, Scheduler } from './schedule';

export type { DeckEntry } from './database';

export interface DeckState {
  status: 'loading' | 'ready' | 'error';
  entries: ReadonlyMap<string, DeckEntry>;
}

let state: DeckState = { status: 'loading', entries: new Map() };
const listeners = new Set<() => void>();
const setState = (next: DeckState) => {
  state = next;
  for (const listener of listeners) listener();
};

/** Tells other tabs to read the deck again. */
const channel =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('tonelab.deck');

async function reload() {
  try {
    const all = await (await openDeck()).getAll('entries');
    setState({ status: 'ready', entries: new Map(all.filter(isAlive).map((e) => [e.word, e])) });
  } catch (error) {
    console.error('deck is unavailable', error);
    setState({ status: 'error', entries: new Map() });
  }
}

/** Call after writing to the database. */
export async function deckChanged() {
  await reload();
  channel?.postMessage('changed');
}

const editListeners = new Set<() => void>();
/** Runs after the learner's own changes, but not after changes that came from the server. */
export function onEdit(listener: () => void) {
  editListeners.add(listener);
  return () => void editListeners.delete(listener);
}
async function edited() {
  await deckChanged();
  for (const listener of editListeners) listener();
}

let started = false;
export function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    channel?.addEventListener('message', () => void reload());
    void reload();
  }
  return () => void listeners.delete(listener);
}
export const snapshot = () => state;

// Loaded on demand: most visits never review a card.
export async function schedulerTools() {
  const { loadScheduler, replay } = await import('./schedule');
  return { scheduler: await loadScheduler(), replay };
}
type Tools = { scheduler: Scheduler; replay: typeof import('./schedule').replay };

/** Brings the computed part of an entry in line with its answers. */
export async function recompute(tx: DeckTransaction, word: string, tools: Tools) {
  const entries = tx.objectStore('entries');
  const entry = await entries.get(word);
  if (!entry) return; // The answers came first; the entry is on its way.
  const answers = await tx.objectStore('reviews').index('word').getAll(word);
  await entries.put({
    ...entry,
    ...tools.replay(tools.scheduler, answers, entry.deletedAt),
    updatedAt: new Date(),
  });
}

let translating = false;
/**
 * Brings the glosses of the deck to the interface language. They are not sent anywhere: every
 * device shows its own language. Without a network the old ones simply stay.
 */
export async function translateDeck(language: GlossLanguage) {
  if (translating) return;
  translating = true;
  try {
    const { lookUp } = await import('../reading/dictionary');
    const db = await openDeck();
    const stale = (await db.getAll('entries')).filter(
      (e) => isAlive(e) && e.glossLanguage !== language,
    );
    const found = await Promise.all(
      stale.map(async (e) => ({ word: e.word, glosses: await lookUp(e.word, language) })),
    );
    if (!found.length) return;
    const tx = db.transaction('entries', 'readwrite');
    for (const { word, glosses } of found) {
      const entry = await tx.store.get(word);
      if (entry)
        await tx.store.put({
          ...entry,
          glosses: glosses.length ? glosses : entry.glosses,
          glossLanguage: language,
        });
    }
    await tx.done;
    await deckChanged();
  } finally {
    translating = false;
  }
}

const after = (now: Date, ...moments: (Date | null | undefined)[]) =>
  // A clock that was set back must not make a new action look older than the previous one.
  new Date(Math.max(+now, ...moments.map((m) => (m ? +m + 1 : 0))));

export async function addWord(word: string, glosses: Gloss[], context: WordContext) {
  const tx = (await openDeck()).transaction('entries', 'readwrite');
  const old = await tx.store.get(word);
  // Another tab may have added and even reviewed it already.
  if (!old || !isAlive(old)) {
    const now = new Date();
    await tx.store.put({
      word,
      glosses,
      context,
      addedAt: after(now, old?.deletedAt),
      deletedAt: old?.deletedAt ?? null,
      introducedAt: null,
      card: null,
      updatedAt: now,
      dirty: 1,
    });
  }
  await tx.done;
  // Without this the browser may drop the deck when the disk gets full.
  void navigator.storage?.persist?.().catch(() => {});
  await edited();
}

export async function removeWord(word: string) {
  const tx = (await openDeck()).transaction('entries', 'readwrite');
  const entry = await tx.store.get(word);
  if (entry) {
    const now = new Date();
    // The row stays as a mark, or another device would bring the word back.
    await tx.store.put({
      ...entry,
      deletedAt: after(now, entry.addedAt, entry.card?.lastReviewAt),
      introducedAt: null,
      card: null,
      updatedAt: now,
      dirty: 1,
    });
  }
  await tx.done;
  await edited();
}

/** When an answer to this card may be dated at the earliest. */
export const answerTime = (entry: DeckEntry) =>
  after(new Date(), entry.card?.lastReviewAt, entry.deletedAt);

/** Saves an answer and returns a function that takes it back. */
export async function saveAnswer(entry: DeckEntry, outcome: Outcome) {
  const tools = await schedulerTools();
  const db = await openDeck();
  const answer: Answer = {
    id: crypto.randomUUID(),
    word: entry.word,
    cardId: String(outcome.card.cardId),
    rating: outcome.revlog.rating as Answer['rating'],
    reviewedAt: outcome.revlog.reviewTime,
    undone: false,
  };
  const write = async (value: Answer) => {
    const tx = db.transaction(['entries', 'reviews', 'meta'], 'readwrite');
    await tx.objectStore('reviews').put({ ...value, dirty: 1 });
    await recompute(tx, entry.word, tools);
    await tx.done;
    await edited();
  };
  await write(answer);
  return () => write({ ...answer, undone: true });
}
