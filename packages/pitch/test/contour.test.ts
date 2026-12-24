import { describe, expect, it } from 'vitest';
import {
  buildContour,
  dropCreak,
  extendRuns,
  fixOctaveJumps,
  gateSilence,
  glide,
  hzToSemitones,
  median,
  medianSmooth,
  removeShortRuns,
  synthVoice,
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

  it('keeps a quiet tail but not a subharmonic slip after it', () => {
    const frame = (hz: number | null, rms: number) => ({ t: 0, hz, rms, aperiodicity: 0 });
    const frames = [
      frame(300, 0.001),
      frame(198, 0.005),
      frame(200, 0.02),
      frame(210, 0.006),
      frame(105, 0.006),
      frame(null, 0.001),
      frame(220, 0.006),
    ];
    const loud = gateSilence(frames, 0.01);
    expect(loud).toEqual([null, null, 200, null, null, null, null]);
    expect(extendRuns(loud, frames, 0.003)).toEqual([null, 198, 200, 210, null, null, null]);
  });

  it('drops creak far below the voice', () => {
    expect(dropCreak([200, 190, 180, 70, null, 185])).toEqual([200, 190, 180, null, null, 185]);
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
  it('does not let a click with a quiet tail survive as speech', () => {
    const frames = Array.from({ length: 40 }, (_, i) => {
      const speech = i < 20;
      const click = i === 25 || i === 26;
      const tail = i > 26 && i < 34;
      return {
        t: i / 100,
        hz: speech ? 200 : click || tail ? 97 : null,
        rms: speech || click ? 0.02 : tail ? 0.005 : 0.001,
        aperiodicity: 0,
      };
    });
    expect(buildContour(frames).voicedSpan).toEqual([0, 0.19]);
  });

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
