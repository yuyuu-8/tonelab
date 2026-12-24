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
