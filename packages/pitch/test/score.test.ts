import { describe, expect, it } from 'vitest';
import {
  buildContour,
  contourFromShape,
  glide,
  resampleVoiced,
  scoreTone,
  scoreWord,
  shapeOf,
  speakerCenter,
  synthVoice,
  TONES,
  trackPitch,
  type Contour,
  type PitchFrame,
  type Tone,
  type WordTone,
} from '../src/index.js';
import { TONE_MODEL } from '../src/tone-model.generated.js';
import human from './fixtures/human-takes.json' with { type: 'json' };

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

/** Held-out recordings of two native speakers; none of them was used to fit the model. */
describe('native speech', () => {
  const load = (length: number) =>
    human.takes
      .filter((t) => t.tones.length === length && !t.tones.startsWith('5'))
      .map((take) => {
        const frames: PitchFrame[] = take.hz.map((hz, i) => ({
          t: i / 100,
          hz: hz || null,
          rms: 10 ** (take.db[i]! / 20),
          aperiodicity: 0,
        }));
        const center = human.centersHz[take.speaker as 'tan' | 'wang'];
        // Fixture words contain no 不 or 一 whose tone would change; 3+3 is the only sandhi.
        const tones = [...take.tones.replace('33', '23')].map((d) => Number(d) as WordTone);
        return { frames, contour: buildContour(frames), tones, center, text: take.text };
      })
      .filter(({ text }) => !/[不一]/.test(text));

  it('recognises isolated syllables', () => {
    const scores = load(1).map((t) => scoreTone(t.contour, t.tones[0] as Tone, t.center)!);
    const share = (test: (s: (typeof scores)[number]) => boolean) =>
      scores.filter((s) => s && test(s)).length / scores.length;
    expect(share((s) => s.closest === s.tone)).toBeGreaterThan(0.85);
    expect(share((s) => s.verdict === 'off')).toBeLessThan(0.1);
  });

  it.each([true, false])('grades words fairly (voice calibrated: %s)', (calibrated) => {
    let graded = 0;
    let falseAlarms = 0;
    let asked = 0;
    let caught = 0;
    for (const { frames, contour, tones, center } of load(2)) {
      const run = (ts: WordTone[]) => scoreWord(frames, contour, ts, calibrated ? center : null)!;
      run(tones).syllables.forEach((score, i) => {
        if (!score) return;
        graded++;
        if (score.verdict === 'off') falseAlarms++;
        for (const wrong of TONES.filter((t) => t !== score.tone)) {
          asked++;
          if (run(tones.with(i, wrong)).syllables[i]?.verdict === 'off') caught++;
        }
      });
    }
    expect(graded).toBeGreaterThan(170);
    expect(falseAlarms / graded).toBeLessThan(0.08);
    expect(caught / asked).toBeGreaterThan(calibrated ? 0.85 : 0.75);
  });
});

describe('scoreWord', () => {
  /** Two synthetic syllables, `gapDb` below them in between. */
  const twoSyllables = (first: number[], second: number[], gapDb: number) => {
    const frame = (st: number | null, db: number, i: number): PitchFrame => ({
      t: i / 100,
      hz: st === null ? null : 200 * 2 ** (st / 12),
      rms: 10 ** (db / 20),
      aperiodicity: 0,
    });
    const gap = Array.from({ length: 4 }, () => [gapDb < 10 ? 2 : null, -20 - gapDb] as const);
    const cells = [
      ...first.map((v) => [v, -20] as const),
      ...gap,
      ...second.map((v) => [v, -20] as const),
    ];
    const frames = cells.map(([st, db], i) => frame(st, db, i));
    return { frames, contour: buildContour(frames) };
  };
  const native = (position: 'first' | 'last', tone: Tone) =>
    contourFromShape(TONE_MODEL[position][tone].mean, 25);

  it('grades each syllable and blames the wrong one', () => {
    const { frames, contour: c } = twoSyllables(native('first', 1), native('last', 4), 20);
    const right = scoreWord(frames, c, [1, 4], 200)!;
    expect(right.syllables.map((s) => s!.verdict)).toEqual(['great', 'great']);
    const wrong = scoreWord(frames, c, [1, 1], 200)!;
    expect(wrong.syllables.map((s) => s!.verdict)).toEqual(['great', 'off']);
    expect(wrong.syllables[1]!.closest).toBe(4);
    expect(wrong.plot.user).toHaveLength(wrong.plot.reference.length);
  });

  it('does not grade neutral tones or a word it cannot split', () => {
    const clear = twoSyllables(native('first', 1), native('last', 4), 20);
    expect(scoreWord(clear.frames, clear.contour, [1, 5], 200)!.syllables[1]).toBeNull();
    const smooth = twoSyllables(native('first', 1), native('last', 4), 0);
    const score = scoreWord(smooth.frames, smooth.contour, [1, 4], 200)!;
    expect(score.separated).toBe(false);
    expect(score.syllables).toEqual([null, null]);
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
    const dipping = contourFromShape([-4.5, 0.5, 4], 50);
    expect(scoreTone(contour(line(-1, -5.5)), 3, 200)!.verdict).not.toBe('off');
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
