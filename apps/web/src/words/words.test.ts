import { describe, expect, it } from 'vitest';
import { CHANGING, groupOf, recordingFor, WORDS } from './words';

const recorded = Object.keys(import.meta.glob('../../public/audio/words/*.mp3'));

describe('practice words', () => {
  it('has enough words for every pair of tones', () => {
    const sizes = new Map<string, number>();
    for (const w of WORDS) sizes.set(groupOf(w), (sizes.get(groupOf(w)) ?? 0) + 1);
    const pairs = ['1', '2', '3', '4'].flatMap((a) => ['1', '2', '3', '4', '5'].map((b) => a + b));
    expect([...sizes.keys()].sort()).toEqual([...pairs, CHANGING].sort());
    expect(Math.min(...sizes.values())).toBeGreaterThanOrEqual(9);
  });

  it('keeps a pair together, so that "next" goes through it', () => {
    const order = WORDS.map(groupOf).filter((g, i, all) => g !== all[i - 1]);
    expect(new Set(order).size).toBe(order.length);
  });

  it('has a recording and both translations of every word, and no word twice', () => {
    expect(new Set(WORDS.map((w) => w.hanzi)).size).toBe(WORDS.length);
    for (const w of WORDS) {
      expect(recorded, w.hanzi).toContain(`../../public/audio/${recordingFor(w)}`);
      expect(w.pinyin.length, w.hanzi).toBe([...w.hanzi].length);
      expect(w.en && /[а-яё]/i.test(w.ru), w.hanzi).toBeTruthy();
    }
  });
});
