import { alignToMean, toneTemplate, type Tone } from './chao.js';
import type { ContourPoint } from './contour.js';

/**
 * Resamples the voiced part of a contour to `n` evenly spaced points,
 * bridging unvoiced gaps by linear interpolation. Returns [] if fewer than 2 voiced points.
 */
export function resampleVoiced(points: ContourPoint[], n: number): number[] {
  const voiced = points.filter((p): p is { t: number; st: number } => p.st !== null);
  if (voiced.length < 2 || n < 2) return [];
  const t0 = voiced[0]!.t;
  const t1 = voiced.at(-1)!.t;
  const out: number[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + ((t1 - t0) * i) / (n - 1);
    while (k < voiced.length - 2 && voiced[k + 1]!.t < t) k++;
    const a = voiced[k]!;
    const b = voiced[k + 1]!;
    const u = b.t === a.t ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    out.push(a.st + (b.st - a.st) * u);
  }
  return out;
}

export interface ToneComparison {
  /** User contour resampled over its voiced span, semitones. */
  user: number[];
  /** Template shifted to the user's mean, same length. */
  reference: number[];
  /** Root-mean-square distance between the two, semitones. */
  rmse: number;
  /** End minus start of the user contour, semitones. Positive means rising. */
  rise: number;
}

/**
 * Shape-only comparison of a single syllable against a tone template.
 * A placeholder for per-syllable DTW scoring.
 */
export function compareToTone(points: ContourPoint[], tone: Tone, n = 50): ToneComparison | null {
  const user = resampleVoiced(points, n);
  if (user.length === 0) return null;
  const reference = alignToMean(toneTemplate(tone, n), user);
  const rmse = Math.sqrt(user.reduce((s, v, i) => s + (v - reference[i]!) ** 2, 0) / n);
  return { user, reference, rmse, rise: user.at(-1)! - user[0]! };
}
