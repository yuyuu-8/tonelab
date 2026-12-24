import type { Contour, ContourPoint } from './contour.js';
import { segmentSyllables } from './segment.js';
import type { PitchFrame } from './tracker.js';

/** Sound is anything this close to the loudest frame, dB… */
const SOUND_BELOW_PEAK_DB = 30;
/** …and above this level, which is about where a quiet room ends, dBFS. */
const SOUND_FLOOR_DB = -50;
/** Voiced bits shorter than this at the edge of a syllable belong to its neighbour, frames. */
const MIN_EDGE_RUN = 5;

export interface SyllableContours {
  /** Pitch points of each syllable, over its whole duration. */
  syllables: ContourPoint[][];
  /** Depth of the energy dip at the least certain cut, dB. */
  minDipDb: number;
}

/**
 * Removes short voiced fragments cut off from the main body by a gap: the tail of the previous
 * vowel that crossed the cut, or a flicker of voicing in a consonant.
 */
export function dropEdgeFragments(points: ContourPoint[]): ContourPoint[] {
  const runs: [number, number][] = [];
  points.forEach((p, i) => {
    if (p.st === null) return;
    const last = runs.at(-1);
    if (last && last[1] === i) last[1]++;
    else runs.push([i, i + 1]);
  });
  const short = (run?: [number, number]) =>
    run && runs.length > 1 && run[1] - run[0] < MIN_EDGE_RUN;
  while (short(runs[0])) runs.shift();
  while (short(runs.at(-1))) runs.pop();
  return points.map((p, i) => (runs.some(([a, b]) => i >= a && i < b) ? p : { ...p, st: null }));
}

/** Splits a recorded word into `count` syllable contours, or null if there is too little sound. */
export function splitSyllables(
  frames: PitchFrame[],
  contour: Contour,
  count: number,
): SyllableContours | null {
  const level = frames.map((f) => 20 * Math.log10(f.rms + 1e-9));
  const threshold = Math.max(SOUND_FLOOR_DB, Math.max(...level) - SOUND_BELOW_PEAK_DB);
  // The sounding part, not the voiced one: a whispery or creaky syllable still takes its place.
  const from = level.findIndex((db) => db > threshold);
  const to = level.findLastIndex((db) => db > threshold) + 1;
  if (from < 0) return null;
  const segmentation = segmentSyllables(level.slice(from, to), count);
  if (!segmentation) return null;
  return {
    syllables: segmentation.syllables.map(([a, b]) =>
      dropEdgeFragments(contour.points.slice(from + a, from + b)),
    ),
    minDipDb: segmentation.minDipDb,
  };
}
