import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { encodeWav, glide, synthVoice } from '@tonelab/pitch';
import { fixturePath, GLIDES } from './fixtures';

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
}
