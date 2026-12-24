import { analyze, parseLexicon } from '@tonelab/reading';
import { describe, expect, it } from 'vitest';
import { contextOf } from './context';
import type { DeckEntry } from './deck';
import { formatInterval } from './interval';
import { buildQueue, NEW_PER_DAY } from './queue';
import { loadScheduler, outcomes, type ReviewCard } from './schedule';

const scheduler = await loadScheduler();
const EVENING = new Date(2026, 11, 24, 21, 0);
const at = (days: number, hours: number) => new Date(2026, 11, 24 + days, hours);
const MINUTES = 60_000;

const entry = (word: string, over: Partial<DeckEntry> = {}): DeckEntry => ({
  word,
  glosses: [],
  context: { before: '', after: '' },
  addedAt: at(-30, 12),
  introducedAt: null,
  card: null,
  deletedAt: null,
  updatedAt: at(-30, 12),
  ...over,
});
const answer = (card: ReviewCard | null, grade: number, now: Date) =>
  outcomes(scheduler, card, now)[grade - 1]!.card;
const words = (entries: DeckEntry[], now: Date) => buildQueue(entries, now).map((e) => e.word);

describe('schedule', () => {
  it('repeats a new word the same day and then after growing breaks', () => {
    let now = EVENING;
    let card: ReviewCard | null = null;
    const breaks: number[] = [];
    for (let i = 0; i < 5; i++) {
      const next = answer(card, 3, now);
      breaks.push(+next.dueAt - +now);
      now = next.dueAt;
      card = next;
    }
    expect(breaks[0]).toBe(10 * MINUTES);
    for (let i = 1; i < breaks.length; i++) expect(breaks[i]).toBeGreaterThan(breaks[i - 1]!);
  });

  it('orders the four answers from the soonest to the latest', () => {
    const due = outcomes(scheduler, null, EVENING).map((o) => +o.card.dueAt);
    expect(due).toEqual([...due].sort((a, b) => a - b));
    expect(new Set(due).size).toBe(4);
  });
});

describe('buildQueue', () => {
  it('counts reviews by the day, not by the hour', () => {
    const learned = answer(answer(null, 3, EVENING), 3, EVENING);
    const due = new Date(learned.dueAt);
    const reviewed = entry('词', { card: learned, introducedAt: EVENING });
    const morning = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 8);
    expect(morning < due).toBe(true);
    expect(words([reviewed], morning)).toEqual(['词']);
    expect(words([reviewed], new Date(+morning - 9 * 60 * MINUTES))).toEqual([]);
  });

  it('puts due steps first, reviews next, new words after them, early steps last', () => {
    const step = answer(null, 1, EVENING);
    const later = answer(null, 3, EVENING);
    const review = answer(null, 4, at(-20, 9));
    const now = new Date(+EVENING + 2 * MINUTES);
    const deck = [
      entry('new'),
      entry('early', { card: later, introducedAt: EVENING }),
      entry('review', { card: review, introducedAt: at(-20, 9) }),
      entry('step', { card: step, introducedAt: EVENING }),
    ];
    expect(words(deck, now)).toEqual(['step', 'review', 'new', 'early']);
  });

  it('introduces a limited number of new words a day', () => {
    const deck = Array.from({ length: 40 }, (_, i) => entry(`w${i}`));
    expect(words(deck, EVENING)).toHaveLength(NEW_PER_DAY);
    const done = entry('done', { card: answer(null, 4, EVENING), introducedAt: EVENING });
    expect(words([...deck, done], EVENING)).toHaveLength(NEW_PER_DAY - 1);
    expect(words([...deck, done], at(1, 9))).toHaveLength(NEW_PER_DAY);
  });
});

describe('contextOf', () => {
  const lexicon = parseLexicon('我 9 1\n喜欢 9 1\n茶 9 1\n你 9 1\n呢 9 1');
  const context = (text: string, word: string) => {
    const tokens = analyze(text, lexicon);
    return contextOf(
      tokens,
      tokens.findIndex((t) => t.text === word),
    );
  };

  it('takes only the sentence around the word', () => {
    expect(context('你呢？我喜欢茶。你呢？', '喜欢')).toEqual({ before: '我', after: '茶。' });
    expect(context('你呢\n“我喜欢茶”', '我')).toEqual({ before: '“', after: '喜欢茶”' });
    expect(context('茶', '茶')).toEqual({ before: '', after: '' });
  });
});

describe('formatInterval', () => {
  it('uses a unit a person would use', () => {
    expect(formatInterval(10 * MINUTES, 'en')).toBe('10 min');
    expect(formatInterval(2 * 1440 * MINUTES, 'ru')).toBe('2 дня');
    expect(formatInterval(90 * 1440 * MINUTES, 'en')).toBe('3 months');
  });
});
