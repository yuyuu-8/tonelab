import { describe, expect, it } from 'vitest';
import {
  buildContour,
  closestTone,
  contourFromShape,
  glide,
  resampleVoiced,
  scoreTone,
  shapeOf,
  speakerCenter,
  synthVoice,
  TONES,
  trackPitch,
  type Contour,
  type Tone,
} from '../src/index.js';
import fixtures from './fixtures/tts-contours.json' with { type: 'json' };

/** A contour already expressed around a 200 Hz speaker centre. */
const contour = (st: number[]): Contour => ({
  points: st.map((v, i) => ({ t: i / 100, st: v })),
  refHz: 200,
  voicedSpan: [0, (st.length - 1) / 100],
});
const line = (from: number, to: number) =>
  Array.from({ length: 50 }, (_, i) => from + ((to - from) * i) / 49);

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

describe('shape', () => {
  it('reads height and slope off a straight line and rebuilds it', () => {
    const shape = shapeOf(line(-1, 5));
    expect(shape[0]).toBeCloseTo(2);
    expect(shape[1]).toBeCloseTo(3, 0);
    expect(shape[2]).toBeCloseTo(0);
    const rebuilt = contourFromShape(shape, 50);
    expect(rebuilt[0]).toBeCloseTo(-1, 0);
    expect(rebuilt.at(-1)).toBeCloseTo(5, 0);
  });
});

describe('scoring native-like speech', () => {
  const accuracy = (takes: typeof fixtures.meijia, useHeight: boolean) =>
    takes.filter((t) => closestTone(shapeOf(t.st), useHeight) === t.tone).length / takes.length;

  it('recognises the voice the model was fitted to', () => {
    expect(accuracy(fixtures.tingting, true)).toBeGreaterThanOrEqual(0.85);
  });
  it('recognises a voice it has never seen', () => {
    expect(accuracy(fixtures.meijia, true)).toBeGreaterThanOrEqual(0.85);
  });
  it('is weaker, but useful, without the speaker register', () => {
    expect(accuracy(fixtures.meijia, false)).toBeGreaterThanOrEqual(0.7);
  });
  it('rarely tells the unseen voice that a correct tone is off', () => {
    const verdicts = fixtures.meijia.map(
      (t) => scoreTone(contour(t.st), t.tone as Tone, 200)!.verdict,
    );
    expect(verdicts.filter((v) => v === 'off').length / verdicts.length).toBeLessThan(0.15);
  });
});

describe('scoreTone', () => {
  it('says what went wrong', () => {
    const advice = (st: number[], tone: Tone) => scoreTone(contour(st), tone, 200)!.advice;
    expect(advice(line(0, -3), 2)).toBe('raiseEnd');
    expect(advice(line(4, 4), 4)).toBe('fallMore');
    expect(advice(line(5, -4), 1)).toBe('keepLevel');
    expect(advice(line(-4, -4), 1)).toBe('speakHigher');
    expect(advice(line(4, 4), 3)).toBe('goLower');
  });

  it('accepts both the low and the dipping third tone', () => {
    const dipping = contourFromShape([-2.4, 2, 3.5, 0], 50);
    expect(scoreTone(contour(line(-3, -5)), 3, 200)!.verdict).not.toBe('off');
    expect(scoreTone(contour(dipping), 3, 200)!.verdict).toBe('great');
  });

  it('ignores height until the speaker is calibrated', () => {
    const low = contour(line(-4, -4));
    expect(scoreTone(low, 1)!.verdict).toBe('great');
    expect(scoreTone(low, 1, 200)!.verdict).toBe('off');
  });

  it('scores tracked audio end to end', () => {
    const say = (from: number, to: number) =>
      buildContour(
        trackPitch(
          synthVoice({
            sampleRate: 48000,
            durationSec: 0.45,
            f0: glide(from, to, 0.45),
            padSec: 0.1,
          }),
          48000,
        ),
      );
    expect(scoreTone(say(280, 150), 4)!.closest).toBe(4);
    expect(scoreTone(say(160, 260), 2)!.closest).toBe(2);
    expect(scoreTone({ points: [], refHz: null, voicedSpan: null }, 1)).toBeNull();
  });
});

describe('speakerCenter', () => {
  it('waits for all four tones and weighs them equally', () => {
    expect(speakerCenter({ 1: [250, 260], 2: [200] })).toBeNull();
    const once = speakerCenter({ 1: [260], 2: [200], 3: [160], 4: [200] })!;
    const drilled = speakerCenter({ 1: [260, 260, 260, 260], 2: [200], 3: [160], 4: [200] })!;
    expect(drilled).toBeCloseTo(once);
    expect(TONES).toHaveLength(4);
  });
});
