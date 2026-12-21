/**
 * Cost of pitch tracking, fed the way an AudioWorklet feeds it (128-sample blocks at 48 kHz).
 * Run: pnpm --filter @tonelab/pitch bench
 */
import { glide, PitchTracker, synthVoice } from '../src/index.js';

const RATE = 48000;
const SECONDS = 20;
const audio = synthVoice({ sampleRate: RATE, durationSec: SECONDS, f0: glide(120, 300, SECONDS) });

for (let run = 1; run <= 5; run++) {
  const tracker = new PitchTracker(RATE);
  const t0 = performance.now();
  let frames = 0;
  for (let i = 0; i < audio.length; i += 128)
    frames += tracker.push(audio.subarray(i, i + 128)).length;
  const ms = performance.now() - t0;
  console.log(
    `run ${run}: ${frames} frames, ${(ms / frames).toFixed(3)} ms/frame, ` +
      `${(ms / SECONDS / 10).toFixed(2)}% of one CPU core, ${Math.round((SECONDS * 1000) / ms)}× real time`,
  );
}
