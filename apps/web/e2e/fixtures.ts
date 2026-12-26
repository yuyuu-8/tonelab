import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
export const fixturePath = (name: string) => path.join(dir, 'fixtures', `${name}.wav`);

/** Synthetic voice glides played through Chrome's fake microphone. */
export const GLIDES = {
  rising: { from: 160, to: 260 },
  falling: { from: 280, to: 150 },
} as const;

/** 高兴 (tones 1 + 4): two glides with a silent consonant between them. */
export const WORD = [
  { from: 271, to: 271 },
  { from: 246, to: 162 },
] as const;

/** Launch options that make Chrome's microphone play `fixture` once, starting when the page opens it. */
export const fakeMic = (fixture: keyof typeof GLIDES | 'word') => ({
  launchOptions: {
    args: [
      '--disable-audio-output', // As in playwright.config.ts, which this replaces.
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${fixturePath(fixture)}%noloop`,
    ],
  },
});
