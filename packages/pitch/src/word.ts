import { hzToSemitones, type Contour } from './contour.js';
import type { WordTone } from './sandhi.js';
import { scoreSyllable, syllableContour, type Position, type ToneScore } from './score.js';
import { shapeOf } from './shape.js';
import { splitSyllables } from './syllables.js';
import { TONE_MODEL } from './tone-model.generated.js';
import type { PitchFrame } from './tracker.js';

/** With a shallower energy dip than this the cut is a guess, and a guess must not be graded, dB. */
const MIN_DIP_DB = 3;

export interface WordPlot {
  /** Semitones per frame, null where there is nothing to draw. */
  user: (number | null)[];
  reference: (number | null)[];
}

export interface WordScore {
  /**
   * One entry per syllable. Null when it is not graded: neutral tones, and syllables whose
   * pitch could not be measured (whispered or creaky throughout).
   */
  syllables: (ToneScore | null)[];
  /** False when the syllables could not be told apart; then nothing is graded. */
  separated: boolean;
  plot: WordPlot;
}

const positionOf = (i: number, count: number): Position =>
  count === 1 ? 'alone' : i === 0 ? 'first' : i === count - 1 ? 'last' : 'middle';

/** Scores a word against its spoken tones, i.e. after sandhi (see `spokenTones`). */
export function scoreWord(
  frames: PitchFrame[],
  contour: Contour,
  tones: readonly WordTone[],
  centerHz: number | null = null,
): WordScore | null {
  if (contour.refHz === null || contour.voicedSpan === null) return null;
  const split = splitSyllables(frames, contour, tones.length);
  const separated = split !== null && split.minDipDb >= MIN_DIP_DB;

  const graded = tones.map((tone, i) => {
    const samples = separated && tone !== 5 ? syllableContour(split.syllables[i]!) : null;
    const position = positionOf(i, tones.length);
    return samples && tone !== 5 ? { tone, position, samples } : null;
  });

  // Without calibration, assume the word as a whole sits where a native would put it: the
  // syllables' heights relative to each other still say a lot. One syllable says nothing.
  let offset: number | null = null;
  const known = graded.filter((g) => g !== null);
  if (centerHz !== null) offset = hzToSemitones(contour.refHz, centerHz);
  else if (known.length > 1) {
    const misses = known.map((g) => TONE_MODEL[g.position][g.tone].mean[0] - shapeOf(g.samples)[0]);
    offset = misses.reduce((s, v) => s + v, 0) / misses.length;
  }

  const shift = offset ?? 0;
  const syllables = graded.map((g) =>
    g
      ? scoreSyllable(
          g.samples.map((v) => v + shift),
          g.tone,
          g.position,
          offset !== null,
        )
      : null,
  );

  const start = contour.points.findIndex((p) => p.st !== null);
  const end = contour.points.findLastIndex((p) => p.st !== null) + 1;
  const user = contour.points.slice(start, end).map((p) => (p.st === null ? null : p.st + shift));
  const reference = new Array<number | null>(user.length).fill(null);
  syllables.forEach((score, i) => {
    if (!score || !split) return;
    const voiced = split.syllables[i]!.filter((p) => p.st !== null);
    const from = contour.points.findIndex((p) => p.t === voiced[0]!.t) - start;
    const to = contour.points.findIndex((p) => p.t === voiced.at(-1)!.t) - start;
    for (let k = from; k <= to; k++) {
      const at = ((k - from) / Math.max(1, to - from)) * (score.reference.length - 1);
      const [low, high] = [Math.floor(at), Math.ceil(at)];
      reference[k] =
        score.reference[low]! + (score.reference[high]! - score.reference[low]!) * (at - low);
    }
  });
  return { syllables, separated, plot: { user, reference } };
}
