import { describe, expect, it } from 'vitest';
import { synthVoice, Yin } from '../src/index.js';

const RATE = 16000;
const FRAME = 768;

const sine = (hz: number, n = FRAME, rate = RATE) =>
  Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));

describe('Yin', () => {
  const yin = new Yin(RATE, FRAME);

  it.each([80, 110, 150, 220, 330, 440])('finds a %i Hz sine within 0.3%%', (hz) => {
    const { hz: found } = yin.detect(sine(hz));
    expect(found).not.toBeNull();
    expect(Math.abs(found! - hz) / hz).toBeLessThan(0.003);
  });

  it('finds the fundamental of a harmonic-rich voice, not an overtone', () => {
    const frame = synthVoice({ sampleRate: RATE, durationSec: FRAME / RATE, f0: () => 120 });
    const { hz } = yin.detect(frame.subarray(0, FRAME));
    expect(hz).toBeCloseTo(120, 0);
  });

  it('reports noise as unvoiced', () => {
    let seed = 7;
    const noise = Float32Array.from({ length: FRAME }, () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff - 0.5;
    });
    const result = yin.detect(noise);
    expect(result.hz).toBeNull();
    expect(result.aperiodicity).toBeGreaterThan(0.35);
  });

  it('rejects a frame too short for the lowest pitch', () => {
    expect(() => new Yin(RATE, 300, { minHz: 70 })).toThrow(/too short/);
  });
});
