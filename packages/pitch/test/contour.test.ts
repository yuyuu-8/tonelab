import { describe, expect, it } from 'vitest';
import {
  alignToMean,
  buildContour,
  fixOctaveJumps,
  glide,
  hzToSemitones,
  median,
  medianSmooth,
  removeShortRuns,
  synthVoice,
  toneTemplate,
  trackPitch,
} from '../src/index.js';

describe('contour helpers', () => {
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it('semitones', () => {
    expect(hzToSemitones(220, 110)).toBeCloseTo(12);
    expect(hzToSemitones(100, 100)).toBe(0);
  });

  it('folds octave errors back', () => {
    const track = [200, 201, 202, 404, 203, 204, 102, 205];
    const fixed = fixOctaveJumps(track);
    expect(fixed[3]).toBeCloseTo(202);
    expect(fixed[6]).toBeCloseTo(204);
  });

  it('drops short voiced blips', () => {
    expect(removeShortRuns([null, 100, null, 1, 2, 3, null], 2)).toEqual([
      null,
      null,
      null,
      1,
      2,
      3,
      null,
    ]);
  });

  it('median smoothing keeps gaps', () => {
    expect(medianSmooth([100, 300, 100, null, 100])).toEqual([100, 100, 100, null, 100]);
  });
});

describe('buildContour', () => {
  it('normalizes a tone-2 glide to rise about 9 semitones around the speaker median', () => {
    const rate = 48000;
    const audio = synthVoice({
      sampleRate: rate,
      durationSec: 0.5,
      f0: glide(150, 250, 0.5),
      padSec: 0.15,
    });
    const contour = buildContour(trackPitch(audio, rate));
    const voiced = contour.points.filter((p) => p.st !== null).map((p) => p.st!);
    expect(contour.refHz).toBeGreaterThan(180);
    expect(contour.refHz).toBeLessThan(210);
    expect(voiced.at(-1)! - voiced[0]!).toBeGreaterThan(7.5);
    expect(contour.voicedSpan![0]).toBeGreaterThan(0.1);
    expect(contour.voicedSpan![1]).toBeLessThan(0.7);
  });
});

describe('tone templates', () => {
  it('have the expected shapes', () => {
    const [t1, t2, t3, t4] = ([1, 2, 3, 4] as const).map((t) => toneTemplate(t, 21));
    expect(t1!.at(-1)! - t1![0]!).toBeCloseTo(0);
    expect(t2!.at(-1)!).toBeGreaterThan(t2![0]!);
    expect(Math.min(...t3!)).toBeLessThan(t3![0]!);
    expect(t3!.at(-1)!).toBeGreaterThan(Math.min(...t3!));
    expect(t4!.at(-1)!).toBeLessThan(t4![0]!);
  });

  it('align by mean', () => {
    expect(alignToMean([0, 2], [10, 10])).toEqual([9, 11]);
  });
});
