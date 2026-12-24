import type { Gloss, GlossLanguage } from '@tonelab/reading';
import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { WordContext } from './context';
import type { Answer, ReviewCard } from './schedule';

export interface DeckEntry {
  word: string;
  /** Copied from the dictionary, so that reviewing works offline. */
  glosses: Gloss[];
  /** Interface language the glosses were looked up for; unknown for words from other devices. */
  glossLanguage?: GlossLanguage;
  context: WordContext;
  addedAt: Date;
  /** The word is in the deck when it was added later than deleted. */
  deletedAt: Date | null;
  /** First answer; null while the word is new. Like `card`, computed from the answers. */
  introducedAt: Date | null;
  card: ReviewCard | null;
  /** Last change of anything above on this device. */
  updatedAt: Date;
}

/** 1 while the server has not confirmed the row: IndexedDB cannot index booleans. */
interface Dirty {
  dirty: 0 | 1;
}
export type StoredEntry = DeckEntry & Dirty;
export type StoredAnswer = Answer & Dirty;

export interface SyncMeta {
  cursor: number;
  syncedAt: Date | null;
}

export interface DeckSchema extends DBSchema {
  entries: { key: string; value: StoredEntry; indexes: { dirty: number } };
  reviews: { key: string; value: StoredAnswer; indexes: { dirty: number; word: string } };
  /** `sync` exists only while this device is connected. */
  meta: { key: 'sync'; value: SyncMeta };
}
export type DeckDatabase = IDBPDatabase<DeckSchema>;
export type DeckTransaction = IDBPTransaction<
  DeckSchema,
  ('entries' | 'reviews' | 'meta')[],
  'readwrite'
>;

export const isAlive = (e: Pick<DeckEntry, 'addedAt' | 'deletedAt'>) =>
  !e.deletedAt || e.addedAt > e.deletedAt;

/** Version 1 kept whole FSRS log records and deleted words without a trace. */
interface OldReview {
  id: string;
  word: string;
  revlog: { cardId: string | number; rating: number; reviewTime: Date };
}

let database: Promise<DeckDatabase> | null = null;
export function openDeck(): Promise<DeckDatabase> {
  database ??= openDB<DeckSchema>('tonelab', 2, {
    async upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        db.createObjectStore('entries', { keyPath: 'word' });
        db.createObjectStore('reviews', { keyPath: 'id' });
      }
      db.createObjectStore('meta');
      const entries = tx.objectStore('entries');
      const reviews = tx.objectStore('reviews');
      entries.createIndex('dirty', 'dirty');
      reviews.createIndex('dirty', 'dirty');
      reviews.createIndex('word', 'word');
      if (oldVersion !== 1) return;

      const kept = new Map<string, Date>();
      for (const entry of await entries.getAll()) {
        kept.set(entry.word, entry.addedAt);
        // Answers from before the word was deleted and added again must stay forgotten.
        await entries.put({ ...entry, deletedAt: new Date(+entry.addedAt - 1), dirty: 1 });
      }
      for (const old of (await reviews.getAll()) as unknown as OldReview[]) {
        const { id, word, revlog } = old;
        if (!kept.has(word)) await reviews.delete(id);
        else
          await reviews.put({
            id,
            word,
            cardId: String(revlog.cardId),
            rating: revlog.rating as Answer['rating'],
            reviewedAt: revlog.reviewTime,
            undone: false,
            dirty: 1,
          });
      }
    },
    // A newer version of the site is open in another tab: let it upgrade.
    blocking: () => void database?.then((db) => db.close()).finally(() => (database = null)),
    terminated: () => (database = null),
  }).catch((error: unknown) => {
    database = null;
    throw error;
  });
  return database;
}
