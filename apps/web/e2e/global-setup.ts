import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { encodeWav, glide, synthVoice } from '@tonelab/pitch';
import { fixturePath, GLIDES, WORD } from './fixtures';

export default function globalSetup() {
  const rate = 48000;
  for (const [name, { from, to }] of Object.entries(GLIDES)) {
    const file = fixturePath(name);
    mkdirSync(path.dirname(file), { recursive: true });
    const audio = synthVoice({
      sampleRate: rate,
      durationSec: 0.5,
      f0: glide(from, to, 0.5),
      padSec: 0.4,
    });
    writeFileSync(file, encodeWav(audio, rate));
  }

  const syllables = WORD.map(({ from, to }) =>
    synthVoice({ sampleRate: rate, durationSec: 0.3, f0: glide(from, to, 0.3), padSec: 0.05 }),
  );
  const lead = Math.round(0.4 * rate);
  const audio = new Float32Array(syllables.reduce((n, s) => n + s.length, 2 * lead));
  let offset = lead;
  for (const syllable of syllables) {
    audio.set(syllable, offset);
    offset += syllable.length;
  }
  writeFileSync(fixturePath('word'), encodeWav(audio, rate));
}
