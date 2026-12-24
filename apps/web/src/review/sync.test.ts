import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadScheduler,
  outcomes,
  replay,
  type Answer,
  type Outcome,
  type ReviewCard,
} from './schedule';

const scheduler = await loadScheduler();
const START = new Date('2026-12-01T10:00:00Z');

/** Answers a card the way the page does and keeps the log. */
function practise(ratings: number[]) {
  let card: ReviewCard | null = null;
  let now = START;
  const answers: Answer[] = [];
  for (const rating of ratings) {
    const outcome: Outcome = outcomes(scheduler, card, now)[rating - 1]!;
    const next: ReviewCard = outcome.card;
    card = next;
    answers.push({
      id: crypto.randomUUID(),
      word: '词',
      cardId: String(next.cardId),
      rating: rating as Answer['rating'],
      reviewedAt: now,
      undone: false,
    });
    now = new Date(+next.dueAt + 3_600_000);
  }
  return { card: card!, answers };
}

describe('replay', () => {
  it('rebuilds exactly the card that was built answer by answer', () => {
    const { card, answers } = practise([3, 3, 1, 3, 2, 4, 3]);
    expect(replay(scheduler, [...answers].reverse(), null).card).toEqual(card);
  });

  it('skips answers taken back or given before the word was deleted', () => {
    const { answers } = practise([3, 3, 3]);
    const undone = answers.map((a, i) => ({ ...a, undone: i === 2 }));
    expect(replay(scheduler, undone, null)).toEqual(replay(scheduler, answers.slice(0, 2), null));
    expect(replay(scheduler, answers, answers[2]!.reviewedAt).card).toBeNull();
  });
});

describe('deck', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    vi.resetModules();
  });

  it('keeps progress from the first version of the database', async () => {
    const { card, answers } = practise([3, 3, 3]);
    const old = await openDB('tonelab', 1, {
      upgrade(db) {
        db.createObjectStore('entries', { keyPath: 'word' });
        db.createObjectStore('reviews', { keyPath: 'id' });
      },
    });
    const addedAt = new Date(+START - 1000);
    const context = { before: '', after: '' };
    await old.put('entries', {
      word: '词',
      glosses: [],
      context,
      addedAt,
      introducedAt: START,
      card,
      updatedAt: START,
    });
    for (const a of answers)
      await old.put('reviews', {
        id: a.id,
        word: a.word,
        revlog: { cardId: a.cardId, rating: a.rating, reviewTime: a.reviewedAt },
      });
    await old.put('reviews', {
      id: 'orphan',
      word: '删',
      revlog: { cardId: 'x', rating: 3, reviewTime: START },
    });
    old.close();

    const { openDeck } = await import('./database');
    const { recompute, schedulerTools } = await import('./deck');
    const db = await openDeck();
    expect(await db.count('reviews')).toBe(3);
    expect(await db.countFromIndex('entries', 'dirty', 1)).toBe(1);
    const tx = db.transaction(['entries', 'reviews', 'meta'], 'readwrite');
    await recompute(tx, '词', await schedulerTools());
    await tx.done;
    expect((await db.get('entries', '词'))!.card).toEqual(card);
  });

  it('starts a word afresh when it is deleted and added again', async () => {
    const { openDeck } = await import('./database');
    const deck = await import('./deck');
    const read = async () => (await (await openDeck()).get('entries', '词'))!;
    const context = { before: '', after: '' };
    await deck.addWord('词', [], context);
    const entry = await read();
    const undo = await deck.saveAnswer(
      entry,
      outcomes(scheduler, null, deck.answerTime(entry))[3]!,
    );
    expect((await read()).card!.reps).toBe(1);
    await undo();
    expect((await read()).card).toBeNull();
    await deck.saveAnswer(entry, outcomes(scheduler, null, deck.answerTime(entry))[3]!);
    await deck.removeWord('词');
    expect(deck.snapshot().entries.size).toBe(0);
    await deck.addWord('词', [], context);
    expect(deck.snapshot().entries.get('词')!.card).toBeNull();
  });
});
