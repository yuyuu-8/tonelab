/** Synthetic test signals: a buzzy "voice" with a controllable F0 track. */
export interface SynthOptions {
  sampleRate: number;
  durationSec: number;
  /** F0 at time t (seconds), Hz. */
  f0: (t: number) => number;
  /** Number of harmonics; amplitudes fall off as 1/k like a glottal source. */
  harmonics?: number;
  amplitude?: number;
  /** Seconds of silence before and after the voiced part. */
  padSec?: number;
  /** Amplitude of uniform white noise added throughout. */
  noise?: number;
  /** Deterministic noise seed. */
  seed?: number;
}

export function synthVoice(options: SynthOptions): Float32Array {
  const {
    sampleRate,
    durationSec,
    f0,
    harmonics = 12,
    amplitude = 0.3,
    padSec = 0,
    noise = 0,
    seed = 1,
  } = options;
  const pad = Math.round(padSec * sampleRate);
  const voiced = Math.round(durationSec * sampleRate);
  const out = new Float32Array(voiced + 2 * pad);
  const fade = Math.round(0.01 * sampleRate);
  let phase = 0;
  for (let i = 0; i < voiced; i++) {
    const t = i / sampleRate;
    const hz = f0(t);
    phase += (2 * Math.PI * hz) / sampleRate;
    let s = 0;
    for (let k = 1; k <= harmonics && k * hz < sampleRate / 2; k++) s += Math.sin(k * phase) / k;
    const env = Math.min(1, i / fade, (voiced - i) / fade);
    out[pad + i] = amplitude * env * s * 0.6;
  }
  if (noise > 0) {
    let state = seed >>> 0 || 1;
    for (let i = 0; i < out.length; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      out[i]! += noise * ((state >>> 0) / 0xffffffff - 0.5) * 2;
    }
  }
  return out;
}

/** Linear F0 glide from `fromHz` to `toHz` over `durationSec`. */
export const glide =
  (fromHz: number, toHz: number, durationSec: number) =>
  (t: number): number =>
    fromHz + (toHz - fromHz) * Math.min(1, t / durationSec);

/** Encodes mono float samples as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}
