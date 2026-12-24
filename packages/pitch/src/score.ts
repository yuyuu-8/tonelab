import { hzToSemitones, type Contour } from './contour.js';
import { resampleVoiced } from './resample.js';
import { contourFromShape, shapeOf, type Shape } from './shape.js';
import { TONE_MODEL } from './tone-model.generated.js';

/** Tones of an isolated syllable. The neutral tone only exists inside words. */
export type Tone = 1 | 2 | 3 | 4;
export const TONES: readonly Tone[] = [1, 2, 3, 4];

export interface ToneStats {
  mean: Shape;
  sd: Shape;
}

/**
 * The dictionary "214" third tone: dips, then rises. The reference voice only ever says the
 * low "half" third tone, so this variant is set by hand. It is accepted when the learner is
 * practising tone 3, but never proposed as "you said tone 3 instead": it is too close to a
 * native second tone, which also dips before rising.
 */
const FULL_THIRD: ToneStats = { mean: [-2.4, 2, 3.5, 0], sd: [1.4, 1.9, 1.5, 1.1] };

export type Verdict = 'great' | 'close' | 'off';

export type Advice =
  'raiseEnd' | 'riseEarlier' | 'fallMore' | 'keepLevel' | 'startHigher' | 'goLower' | 'speakHigher';

export interface ToneScore {
  tone: Tone;
  /** Tone the contour resembles most. */
  closest: Tone;
  verdict: Verdict;
  /** Typical deviation from the target tone, in standard deviations of the reference voice. */
  distance: number;
  /** What to change first, or null when there is nothing specific to say. */
  advice: Advice | null;
  /** End minus start, semitones. */
  rise: number;
  /** Learner and reference contours for plotting, semitones, same length. */
  user: number[];
  reference: number[];
  /** Whether the speaker's register was known, so height was judged too. */
  calibrated: boolean;
}

/** Deviations of each compared coefficient in standard deviations. The cubic term is noise. */
function deviations(shape: Shape, { mean, sd }: ToneStats, useHeight: boolean): number[] {
  const from = useHeight ? 0 : 1;
  return [0, 1, 2].slice(from).map((k) => (shape[k]! - mean[k]!) / sd[k]!);
}

/** Gaussian negative log-likelihood: a tone with loose statistics must not win by looseness. */
function cost(shape: Shape, stats: ToneStats, useHeight: boolean): number {
  const z = deviations(shape, stats, useHeight);
  const sds = stats.sd.slice(useHeight ? 0 : 1, 3);
  return z.reduce((s, v) => s + v * v, 0) / 2 + sds.reduce((s, v) => s + Math.log(v), 0);
}

export function closestTone(shape: Shape, useHeight: boolean): Tone {
  return TONES.reduce((a, b) =>
    cost(shape, TONE_MODEL[b], useHeight) < cost(shape, TONE_MODEL[a], useHeight) ? b : a,
  );
}

function adviceFor(tone: Tone, user: number[], shape: Shape, calibrated: boolean): Advice | null {
  const n = user.length;
  const low = Math.min(...user);
  const lowAt = user.indexOf(low) / (n - 1);
  const start = user[0]!;
  const end = user.at(-1)!;
  switch (tone) {
    case 1:
      if (Math.abs(end - start) > 2 || Math.max(...user) - low > 3) return 'keepLevel';
      return calibrated && shape[0] < TONE_MODEL[1].mean[0] - 2 ? 'speakHigher' : null;
    case 2:
      if (end - low < 2) return 'raiseEnd';
      return lowAt > 0.6 ? 'riseEarlier' : null;
    case 3:
      return start - low < 2 || (calibrated && low > -2.5) ? 'goLower' : null;
    case 4:
      if (start - end < 3) return 'fallMore';
      return calibrated && start < 0 ? 'startHigher' : null;
  }
}

/**
 * Scores one syllable against a tone.
 *
 * `centerHz` is the middle of the speaker's range (see `speakerCenter`). Without it a lone
 * syllable's height is unknowable, so only the shape is judged, which is noticeably weaker:
 * a low level third tone then looks like a first tone.
 */
export function scoreTone(
  contour: Contour,
  tone: Tone,
  centerHz: number | null = null,
  n = 50,
): ToneScore | null {
  const relative = resampleVoiced(contour.points, n);
  if (relative.length === 0 || contour.refHz === null) return null;

  const calibrated = centerHz !== null;
  const offset = calibrated ? hzToSemitones(contour.refHz, centerHz) : 0;
  const user = relative.map((v) => v + offset);
  const shape = shapeOf(user);

  const variants = tone === 3 ? [TONE_MODEL[3], FULL_THIRD] : [TONE_MODEL[tone]];
  const target = variants.reduce((a, b) =>
    cost(shape, b, calibrated) < cost(shape, a, calibrated) ? b : a,
  );
  const z = deviations(shape, target, calibrated);
  const distance = Math.sqrt(z.reduce((s, v) => s + v * v, 0) / z.length);

  let closest = closestTone(shape, calibrated);
  if (
    closest !== tone &&
    cost(shape, target, calibrated) <= cost(shape, TONE_MODEL[closest], calibrated)
  )
    closest = tone;

  const verdict: Verdict =
    closest === tone && distance < 1.5
      ? 'great'
      : (closest === tone && distance < 2.5) || distance < 1.2
        ? 'close'
        : 'off';

  const height = calibrated ? target.mean[0] : shape[0];
  return {
    tone,
    closest,
    verdict,
    distance,
    advice: verdict === 'great' ? null : adviceFor(tone, user, shape, calibrated),
    rise: user.at(-1)! - user[0]!,
    user,
    reference: contourFromShape([height, target.mean[1], target.mean[2], target.mean[3]], n),
    calibrated,
  };
}

/** Mean pitch of the speaker's recent recordings, Hz, grouped by the tone they were practising. */
export type PitchHistory = Partial<Record<Tone, number[]>>;

/** Average pitch of a contour on the semitone scale, Hz. */
export function meanPitch(contour: Contour): number | null {
  const mean = shapeOf(resampleVoiced(contour.points, 50))[0];
  return contour.refHz === null || Number.isNaN(mean) ? null : contour.refHz * 2 ** (mean / 12);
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
