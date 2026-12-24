/** Shared by the extraction and fitting scripts. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContour } from '../src/contour.js';
import { spokenTones, type WordTone } from '../src/sandhi.js';
import type { PitchFrame } from '../src/tracker.js';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const corpusFile = path.join(root, '.corpus', 'frames.json');

/** One recording: pitch (0 = unvoiced) and level per 10 ms frame. */
export interface Take {
  speaker: 'tan' | 'wang';
  text: string;
  /** Dictionary tones, one digit per syllable. */
  tones: string;
  hz: number[];
  db: number[];
}

export const framesOf = (take: Pick<Take, 'hz' | 'db'>): PitchFrame[] =>
  take.hz.map((hz, i) => ({
    t: i / 100,
    hz: hz || null,
    rms: 10 ** (take.db[i]! / 20),
    aperiodicity: 0,
  }));

export const contourOf = (take: Pick<Take, 'hz' | 'db'>) =>
  buildContour(framesOf(take), { refHz: 200 });

export const spoken = (take: Take): WordTone[] =>
  take.tones.length === 1
    ? [Number(take.tones) as WordTone]
    : spokenTones(
        [...take.text].map((hanzi, i) => ({ hanzi, tone: Number(take.tones[i]) as WordTone })),
      );

/** Every fifth item is never fitted on; tests use only these. Stable across runs. */
export const heldOut = ({ text }: Take): boolean =>
  [...text].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % 5 === 0;
