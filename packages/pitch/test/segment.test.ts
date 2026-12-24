import { describe, expect, it } from 'vitest';
import { dropEdgeFragments, segmentSyllables } from '../src/index.js';

const loud = (n: number) => new Array<number>(n).fill(-20);

describe('segmentSyllables', () => {
  it('cuts at the energy dip even when it is off centre', () => {
    const level = [...loud(30), -28, -36, -28, ...loud(18)];
    const { syllables, minDipDb } = segmentSyllables(level, 2)!;
    expect(syllables).toEqual([
      [0, 31],
      [31, 51],
    ]);
    expect(minDipDb).toBeGreaterThan(8);
  });
  it('admits it when there is no dip', () => {
    expect(segmentSyllables(loud(50), 2)!.minDipDb).toBeLessThan(1);
  });
  it('finds three syllables, one of them after a pause', () => {
    const level = [...loud(20), -35, ...loud(20), ...new Array<number>(30).fill(-60), ...loud(25)];
    const { syllables } = segmentSyllables(level, 3)!;
    expect(syllables[0]![1]).toBe(20);
    expect(syllables[1]![1]).toBeGreaterThanOrEqual(40);
    expect(syllables[1]![1]).toBeLessThanOrEqual(71);
  });
  it('refuses input too short for the word', () => {
    expect(segmentSyllables(loud(5), 2)).toBeNull();
  });
});

describe('dropEdgeFragments', () => {
  it('removes the tail of the previous vowel but keeps the syllable', () => {
    const st = [5, 5, null, null, 0, 1, 2, 3, 4, 5];
    const points = st.map((v, i) => ({ t: i, st: v }));
    expect(dropEdgeFragments(points).map((p) => p.st)).toEqual([
      null,
      null,
      null,
      null,
      0,
      1,
      2,
      3,
      4,
      5,
    ]);
  });
});
