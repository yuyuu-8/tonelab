import { hzToSemitones, type Contour, type ContourPoint } from './contour.js';
import { resampleVoiced } from './resample.js';
import { contourFromShape, shapeOf, type Shape } from './shape.js';
import { TONE_MODEL } from './tone-model.generated.js';

export type Tone = 1 | 2 | 3 | 4;
export const TONES: readonly Tone[] = [1, 2, 3, 4];

/** Where a syllable stands. The same tone is shaped differently alone, inside and at the end. */
export type Position = 'alone' | 'first' | 'middle' | 'last';

export interface ToneStats {
  mean: Shape;
  sd: Shape;
}
export type ToneModel = Record<Position, Record<Tone, ToneStats>>;

export type Verdict = 'great' | 'close' | 'off';

export type Advice =
  'raiseEnd' | 'riseEarlier' | 'fallMore' | 'keepLevel' | 'startHigher' | 'goLower' | 'speakHigher';

export interface ToneScore {
  tone: Tone;
  /** Tone the contour resembles most. */
  closest: Tone;
  verdict: Verdict;
  /** Typical deviation from the target tone, in standard deviations of native speech. */
  distance: number;
  /** What to change first, or null when there is nothing specific to say. */
  advice: Advice | null;
  /** End minus start, semitones. */
  rise: number;
  /** Learner and reference contours, semitones, same length. */
  user: number[];
  reference: number[];
  /** Whether the speaker's register was known, so height was judged too. */
  calibrated: boolean;
}

const SAMPLES = 50;
/** Fewer voiced frames than this (80 ms) are not enough to speak of a melody. */
const MIN_VOICED_FRAMES = 8;
/**
 * How much likelier (in nats) another tone must be before we say "wrong". Telling learners that
 * a correct tone is wrong does more harm than missing a mistake. See docs/devlog.md for the
 * trade-off this number was picked from.
 */
const CRITICISE_MARGIN = 2;
/** Beyond this the contour is unlike any tone, whatever is closest. */
const ALIEN_DISTANCE = 3.5;

/** Deviation of each compared coefficient in standard deviations. */
function deviations(shape: Shape, { mean, sd }: ToneStats, useHeight: boolean): number[] {
  return (useHeight ? [0, 1, 2] : [1, 2]).map((k) => (shape[k]! - mean[k]!) / sd[k]!);
}

/** Gaussian negative log-likelihood: a tone with loose statistics must not win by looseness. */
function cost(shape: Shape, stats: ToneStats, useHeight: boolean): number {
  const z = deviations(shape, stats, useHeight);
  const sds = stats.sd.slice(useHeight ? 0 : 1);
  return z.reduce((s, v) => s + v * v, 0) / 2 + sds.reduce((s, v) => s + Math.log(v), 0);
}

function adviceFor(tone: Tone, user: number[], height: number | null): Advice | null {
  const low = Math.min(...user);
  const lowAt = user.indexOf(low) / (user.length - 1);
  const start = user[0]!;
  const end = user.at(-1)!;
  switch (tone) {
    case 1:
      if (Math.abs(end - start) > 2 || Math.max(...user) - low > 3) return 'keepLevel';
      return height !== null && height < 0 ? 'speakHigher' : null;
    case 2:
      if (end - low < 2.5) return 'raiseEnd';
      return lowAt > 0.6 ? 'riseEarlier' : null;
    case 3:
      return start - low < 2 || (height !== null && low > -2.5) ? 'goLower' : null;
    case 4:
      if (start - end < 4) return 'fallMore';
      return height !== null && start < 1 ? 'startHigher' : null;
  }
}

/** Voiced contour of a syllable at a fixed number of points, or null if there is too little. */
export function syllableContour(points: ContourPoint[]): number[] | null {
  if (points.filter((p) => p.st !== null).length < MIN_VOICED_FRAMES) return null;
  return resampleVoiced(points, SAMPLES);
}

/**
 * Scores one resampled syllable contour. With `useHeight`, `user` must be relative to the middle
 * of the speaker's range; without it only the shape is judged.
 */
export function scoreSyllable(
  user: number[],
  tone: Tone,
  position: Position,
  useHeight: boolean,
): ToneScore {
  const shape = shapeOf(user);
  const costOf = (stats: ToneStats) => cost(shape, stats, useHeight);
  const model = TONE_MODEL[position];

  // Alone, a third tone may dip and rise or just stay low, as it does inside words. The low one
  // is accepted when asked for, but not offered as a guess: it resembles other tones too much.
  const variants =
    tone === 3 && position === 'alone' ? [model[3], TONE_MODEL.first[3]] : [model[tone]];
  const target = variants.reduce((a, b) => (costOf(b) < costOf(a) ? b : a));
  const rival = TONES.reduce((a, b) => (costOf(model[b]) < costOf(model[a]) ? b : a));
  const margin = costOf(target) - costOf(model[rival]);
  const closest = margin <= 0 ? tone : rival;

  const z = deviations(shape, target, useHeight);
  const distance = Math.sqrt(z.reduce((s, v) => s + v * v, 0) / z.length);
  const verdict: Verdict =
    margin > CRITICISE_MARGIN || distance > ALIEN_DISTANCE
      ? 'off'
      : closest === tone && distance < 1.5
        ? 'great'
        : 'close';

  const [height, slope, bend] = target.mean;
  return {
    tone,
    closest,
    verdict,
    distance,
    advice: verdict === 'great' ? null : adviceFor(tone, user, useHeight ? shape[0] : null),
    rise: user.at(-1)! - user[0]!,
    user,
    reference: contourFromShape([useHeight ? height : shape[0], slope, bend], user.length),
    calibrated: useHeight,
  };
}

/**
 * Scores a syllable said on its own.
 *
 * `centerHz` is the middle of the speaker's range (see `speakerCenter`). Without it a lone
 * syllable's height is unknowable, so only the shape is judged.
 */
export function scoreTone(
  contour: Contour,
  tone: Tone,
  centerHz: number | null = null,
): ToneScore | null {
  const relative = syllableContour(contour.points);
  if (relative === null || contour.refHz === null) return null;
  const offset = centerHz === null ? 0 : hzToSemitones(contour.refHz, centerHz);
  return scoreSyllable(
    relative.map((v) => v + offset),
    tone,
    'alone',
    centerHz !== null,
  );
}

/** Mean pitch of the speaker's recent recordings, Hz, grouped by the tone they were practising. */
export type PitchHistory = Partial<Record<Tone, number[]>>;

/** Average pitch of a contour on the semitone scale, Hz. */
export function meanPitch(contour: Contour): number | null {
  const samples = syllableContour(contour.points);
  if (samples === null || contour.refHz === null) return null;
  return contour.refHz * 2 ** (shapeOf(samples)[0] / 12);
}

/**
 * Middle of the speaker's range. Needs every tone at least once and weighs tones equally,
 * otherwise someone drilling only first tones would look like a high-pitched speaker.
 */
export function speakerCenter(history: PitchHistory): number | null {
  let sum = 0;
  for (const tone of TONES) {
    const values = history[tone];
    if (!values?.length) return null;
    sum += values.reduce((s, hz) => s + Math.log2(hz), 0) / values.length;
  }
  return 2 ** (sum / TONES.length);
}
