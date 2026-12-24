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
  /** A voiced run must reach this RMS somewhere to count as speech. ~0.01 ≈ −40 dBFS. */
  minRms?: number;
  /** Once open, the gate follows the voice down to this RMS, so quiet syllable ends survive. */
  sustainRms?: number;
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

/** Largest believable F0 change between neighbouring 10 ms frames in a quiet tail, semitones. */
const MAX_TAIL_STEP_ST = 3;

export function gateSilence(frames: PitchFrame[], minRms: number): Track {
  return frames.map((f) => (f.rms >= minRms ? f.hz : null));
}

/**
 * Second half of a hysteresis gate: grows the loud runs of `track` both ways through quieter
 * voiced frames down to `sustainRms`. Growth stops at a pitch jump: as a voice fades out,
 * YIN tends to slip to a subharmonic, and that tail is not speech melody.
 */
export function extendRuns(track: Track, frames: PitchFrame[], sustainRms: number): Track {
  const out = [...track];
  const extend = (from: number, step: 1 | -1) => {
    for (let i = from + step; i >= 0 && i < frames.length && out[i] === null; i += step) {
      const { hz, rms } = frames[i]!;
      if (hz === null || rms < sustainRms) return;
      if (Math.abs(hzToSemitones(hz, out[i - step]!)) > MAX_TAIL_STEP_ST) return;
      out[i] = hz;
    }
  };
  track.forEach((hz, i) => {
    if (hz === null) return;
    extend(i, 1);
    extend(i, -1);
  });
  return out;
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

/**
 * A voice that sinks to the bottom of its range (third and fourth tones) often turns creaky,
 * and the tracker then reports a subharmonic an octave or two too low. No tone lives that far
 * below the median, so those frames carry no melody.
 */
const CREAK_BELOW_MEDIAN_ST = 11;

export function dropCreak(track: Track): Track {
  const voiced = track.filter((v): v is number => v !== null);
  if (voiced.length === 0) return track;
  const floor = median(voiced) * 2 ** (-CREAK_BELOW_MEDIAN_ST / 12);
  return track.map((hz) => (hz !== null && hz < floor ? null : hz));
}

/** Turns raw tracker frames into a cleaned contour in semitones relative to the speaker. */
export function buildContour(frames: PitchFrame[], options: ContourOptions = {}): Contour {
  const { minRms = 0.01, sustainRms = 0.003, minVoicedMs = 50, medianWindow = 5 } = options;
  const step = frames.length > 1 ? frames[1]!.t - frames[0]!.t : 0.01;

  let track = gateSilence(frames, minRms);
  track = fixOctaveJumps(track);
  track = removeShortRuns(track, Math.max(1, Math.round(minVoicedMs / 1000 / step)));
  // After dropping blips, or a loud click followed by a quiet tail would grow into a fake run.
  track = extendRuns(track, frames, sustainRms);
  track = dropCreak(track);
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
