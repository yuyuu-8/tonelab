import { describe, expect, it } from 'vitest';
import {
  buildContour,
  compareToTone,
  glide,
  resampleVoiced,
  synthVoice,
  trackPitch,
} from '../src/index.js';

describe('resampleVoiced', () => {
  it('interpolates across gaps', () => {
    const pts = [
      { t: 0, st: null },
      { t: 1, st: 0 },
      { t: 2, st: null },
      { t: 3, st: 4 },
    ];
    expect(resampleVoiced(pts, 3)).toEqual([0, 2, 4]);
  });
  it('needs two voiced points', () => {
    expect(resampleVoiced([{ t: 0, st: 1 }], 5)).toEqual([]);
  });
});

describe('compareToTone', () => {
  const rate = 48000;
  const contourOf = (from: number, to: number) =>
    buildContour(
      trackPitch(
        synthVoice({ sampleRate: rate, durationSec: 0.45, f0: glide(from, to, 0.45), padSec: 0.1 }),
        rate,
      ),
    ).points;

  it('a rising glide matches tone 2 better than tone 4', () => {
    const rising = contourOf(160, 260);
    const as2 = compareToTone(rising, 2)!;
    const as4 = compareToTone(rising, 4)!;
    expect(as2.rise).toBeGreaterThan(6);
    expect(as2.rmse).toBeLessThan(as4.rmse);
  });

  it('a falling glide matches tone 4 better than tone 1 and 2', () => {
    const falling = contourOf(280, 150);
    const scores = ([1, 2, 4] as const).map((t) => compareToTone(falling, t)!.rmse);
    expect(scores[2]).toBeLessThan(scores[0]!);
    expect(scores[2]).toBeLessThan(scores[1]!);
  });
});
