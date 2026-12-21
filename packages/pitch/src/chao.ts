/**
 * Mandarin tone templates in Chao tone letters (1 = lowest, 5 = highest),
 * citation forms of isolated syllables. Tone 5 is the neutral tone.
 */
export type Tone = 1 | 2 | 3 | 4 | 5;

/** [relative position 0..1, Chao level] keyframes. */
export const CHAO_KEYFRAMES: Record<Tone, ReadonlyArray<readonly [number, number]>> = {
  1: [
    [0, 5],
    [1, 5],
  ],
  2: [
    [0, 3],
    [0.25, 3],
    [1, 5],
  ],
  3: [
    [0, 2],
    [0.5, 1],
    [1, 4],
  ],
  4: [
    [0, 5],
    [1, 1],
  ],
  5: [
    [0, 3],
    [1, 2],
  ],
};

/**
 * Semitones per Chao level. Isolated-syllable Mandarin spans roughly 8–12 semitones,
 * which is 4 levels × ~2.5. Per-speaker calibration replaces this later.
 */
export const SEMITONES_PER_CHAO_LEVEL = 2.5;

/** Samples a tone template at `n` points, in semitones relative to the middle level (3). */
export function toneTemplate(tone: Tone, n: number): number[] {
  const keys = CHAO_KEYFRAMES[tone];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : i / (n - 1);
    let k = 0;
    while (k < keys.length - 2 && x > keys[k + 1]![0]) k++;
    const [x0, y0] = keys[k]!;
    const [x1, y1] = keys[k + 1]!;
    const u = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
    // Cosine easing: real pitch has no corners.
    const eased = (1 - Math.cos(Math.PI * u)) / 2;
    out.push((y0 + (y1 - y0) * eased - 3) * SEMITONES_PER_CHAO_LEVEL);
  }
  return out;
}

/**
 * Shifts `template` so its mean matches the mean of `target`.
 * Without per-speaker calibration the register of a lone syllable is unknown, so only shape is compared.
 */
export function alignToMean(template: number[], target: number[]): number[] {
  if (template.length === 0 || target.length === 0) return template;
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const shift = mean(target) - mean(template);
  return template.map((v) => v + shift);
}
