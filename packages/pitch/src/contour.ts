import type { PitchFrame } from './tracker.js';

/** One point of a normalized pitch contour. */
export interface ContourPoint {
  t: number;
  /** Semitones relative to the speaker reference, or null where unvoiced. */
  st: number | null;
}

export interface Contour {
  points: ContourPoint[];
  /** Median voiced F0 of the utterance, Hz. Null if nothing was voiced. */
  refHz: number | null;
  /** First and last voiced time, seconds. */
  voicedSpan: [number, number] | null;
}

export interface ContourOptions {
  /** Frames quieter than this RMS are treated as silence. ~0.01 ≈ −40 dBFS. */
  minRms?: number;
  /** Voiced runs shorter than this are dropped as glitches. */
  minVoicedMs?: number;
  /** Median filter length, frames (odd). */
  medianWindow?: number;
  /** Reference F0 to normalize against; defaults to the utterance median. */
  refHz?: number;
}

type Track = (number | null)[];

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export const hzToSemitones = (hz: number, refHz: number): number => 12 * Math.log2(hz / refHz);

export function gateSilence(frames: PitchFrame[], minRms: number): Track {
  return frames.map((f) => (f.rms >= minRms ? f.hz : null));
}

/** Folds octave errors (×2, ×½ — the classic YIN failure) back towards the local median. */
export function fixOctaveJumps(track: Track, window = 9): Track {
  const half = window >> 1;
  return track.map((hz, i) => {
    if (hz === null) return null;
    const neighbours: number[] = [];
    for (let j = Math.max(0, i - half); j <= Math.min(track.length - 1, i + half); j++) {
      const v = track[j];
      if (v !== null && v !== undefined && j !== i) neighbours.push(v);
    }
    if (neighbours.length < 2) return hz;
    const ratio = Math.log2(hz / median(neighbours));
    if (Math.abs(ratio - 1) < 0.25) return hz / 2;
    if (Math.abs(ratio + 1) < 0.25) return hz * 2;
    return hz;
  });
}

/** Nulls out voiced runs shorter than `minFrames` (clicks, breath noise). */
export function removeShortRuns(track: Track, minFrames: number): Track {
  const out = [...track];
  let start = -1;
  for (let i = 0; i <= out.length; i++) {
    const voiced = i < out.length && out[i] !== null;
    if (voiced && start < 0) start = i;
    if (!voiced && start >= 0) {
      if (i - start < minFrames) out.fill(null, start, i);
      start = -1;
    }
  }
  return out;
}

/** Median filter over voiced frames; unvoiced frames stay unvoiced and are not averaged in. */
export function medianSmooth(track: Track, window = 5): Track {
  const half = window >> 1;
  return track.map((hz, i) => {
    if (hz === null) return null;
    const around: number[] = [];
    for (let j = Math.max(0, i - half); j <= Math.min(track.length - 1, i + half); j++) {
      const v = track[j];
      if (v !== null && v !== undefined) around.push(v);
    }
    return median(around);
  });
}

/** Turns raw tracker frames into a cleaned contour in semitones relative to the speaker. */
export function buildContour(frames: PitchFrame[], options: ContourOptions = {}): Contour {
  const { minRms = 0.01, minVoicedMs = 50, medianWindow = 5 } = options;
  const step = frames.length > 1 ? frames[1]!.t - frames[0]!.t : 0.01;

  let track = gateSilence(frames, minRms);
  track = fixOctaveJumps(track);
  track = removeShortRuns(track, Math.max(1, Math.round(minVoicedMs / 1000 / step)));
  track = medianSmooth(track, medianWindow);

  const voiced = track.filter((v): v is number => v !== null);
  const refHz = options.refHz ?? (voiced.length ? median(voiced) : null);

  const points = frames.map((f, i) => {
    const hz = track[i] ?? null;
    return { t: f.t, st: hz !== null && refHz !== null ? hzToSemitones(hz, refHz) : null };
  });

  const firstVoiced = points.find((p) => p.st !== null);
  const lastVoiced = points.findLast((p) => p.st !== null);
  return {
    points,
    refHz,
    voicedSpan: firstVoiced && lastVoiced ? [firstVoiced.t, lastVoiced.t] : null,
  };
}
