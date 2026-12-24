import type { Gloss } from '@tonelab/reading';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { WordContext } from './context';
import type { Outcome, ReviewCard } from './schedule';

export interface DeckEntry {
  word: string;
  /** Copied from the dictionary, so that reviewing works offline. */
  glosses: Gloss[];
  context: WordContext;
  addedAt: Date;
  /** First answer; null while the word is new. */
  introducedAt: Date | null;
  card: ReviewCard | null;
  updatedAt: Date;
}

interface ReviewLog {
  id: string;
  word: string;
  /** Kept whole: FSRS can later be tuned to the learner from this history. */
  revlog: Outcome['revlog'];
}

interface DeckSchema extends DBSchema {
  entries: { key: string; value: DeckEntry };
  reviews: { key: string; value: ReviewLog };
}

export type DeckState =
  | { status: 'loading' | 'error'; entries: ReadonlyMap<string, DeckEntry> }
  | { status: 'ready'; entries: ReadonlyMap<string, DeckEntry> };

let state: DeckState = { status: 'loading', entries: new Map() };
const listeners = new Set<() => void>();
const setState = (next: DeckState) => {
  state = next;
  for (const listener of listeners) listener();
};

/** Tells other tabs to read the deck again. */
const channel =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('tonelab.deck');

let database: Promise<IDBPDatabase<DeckSchema>> | null = null;
function open() {
  database ??= openDB<DeckSchema>('tonelab', 1, {
    upgrade(db) {
      db.createObjectStore('entries', { keyPath: 'word' });
      db.createObjectStore('reviews', { keyPath: 'id' });
    },
  }).catch((error: unknown) => {
    database = null;
    throw error;
  });
  return database;
}

async function reload() {
  try {
    const all = await (await open()).getAll('entries');
    setState({ status: 'ready', entries: new Map(all.map((e) => [e.word, e])) });
  } catch (error) {
    console.error('deck is unavailable', error);
    setState({ status: 'error', entries: new Map() });
  }
}

async function changed() {
  await reload();
  channel?.postMessage('changed');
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

export async function addWord(word: string, glosses: Gloss[], context: WordContext) {
  const now = new Date();
  const db = await open();
  const tx = db.transaction('entries', 'readwrite');
  // Another tab may have added and even reviewed it already.
  if (!(await tx.store.get(word)))
    await tx.store.put({
      word,
      glosses,
      context,
      addedAt: now,
      introducedAt: null,
      card: null,
      updatedAt: now,
    });
  await tx.done;
  // Without this the browser may drop the deck when the disk gets full.
  void navigator.storage?.persist?.().catch(() => {});
  await changed();
}

export async function removeWord(word: string) {
  await (await open()).delete('entries', word);
  await changed();
}

/** Saves an answer and returns a function that takes it back. */
export async function saveAnswer(entry: DeckEntry, outcome: Outcome, now: Date) {
  const db = await open();
  const id = crypto.randomUUID();
  const tx = db.transaction(['entries', 'reviews'], 'readwrite');
  await Promise.all([
    tx.objectStore('entries').put({
      ...entry,
      card: outcome.card,
      introducedAt: entry.introducedAt ?? now,
      updatedAt: now,
    }),
    tx.objectStore('reviews').put({ id, word: entry.word, revlog: outcome.revlog }),
    tx.done,
  ]);
  await changed();
  return async () => {
    const undo = db.transaction(['entries', 'reviews'], 'readwrite');
    await Promise.all([
      undo.objectStore('entries').put(entry),
      undo.objectStore('reviews').delete(id),
      undo.done,
    ]);
    await changed();
  };
}
