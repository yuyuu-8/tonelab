import { describe, expect, it } from 'vitest';
import { glide, PitchTracker, synthVoice, trackPitch } from '../src/index.js';

const voicedHz = (frames: { hz: number | null; rms: number }[]) =>
  frames.filter((f) => f.rms > 0.01 && f.hz !== null).map((f) => f.hz!);

describe('PitchTracker', () => {
  it.each([48000, 44100])('tracks a rising glide (tone 2 shape) at %i Hz input', (rate) => {
    const audio = synthVoice({
      sampleRate: rate,
      durationSec: 0.5,
      f0: glide(150, 250, 0.5),
      padSec: 0.1,
    });
    const hz = voicedHz(trackPitch(audio, rate));
    expect(hz.length).toBeGreaterThan(35);
    // Ends of the contour: frames straddle the onset/offset, so allow a few percent.
    expect(hz[2]! / 150).toBeGreaterThan(0.95);
    expect(hz[2]! / 150).toBeLessThan(1.1);
    expect(hz.at(-3)! / 250).toBeGreaterThan(0.9);
    expect(hz.at(-3)! / 250).toBeLessThan(1.05);
    // Monotone rise, allowing tiny wobble.
    const drops = hz.slice(1).filter((v, i) => v < hz[i]! * 0.98).length;
    expect(drops).toBe(0);
  });

  it('emits one frame per 10 ms hop regardless of block size', () => {
    const rate = 48000;
    const audio = synthVoice({ sampleRate: rate, durationSec: 1, f0: () => 200 });
    const tracker = new PitchTracker(rate);
    let frames = 0;
    for (let i = 0; i < audio.length; i += 128)
      frames += tracker.push(audio.subarray(i, i + 128)).length;
    const oneShot = trackPitch(audio, rate).length;
    expect(frames).toBe(oneShot);
    // 1 s minus one 48 ms frame, at 100 frames/s.
    expect(frames).toBeGreaterThanOrEqual(94);
    expect(frames).toBeLessThanOrEqual(96);
  });

  it('timestamps frames at their centre', () => {
    const rate = 48000;
    const audio = synthVoice({ sampleRate: rate, durationSec: 0.3, f0: () => 200, padSec: 0.2 });
    const frames = trackPitch(audio, rate);
    const firstLoud = frames.find((f) => f.rms > 0.05)!;
    expect(firstLoud.t).toBeGreaterThan(0.17);
    expect(firstLoud.t).toBeLessThan(0.23);
  });

  it('stays mostly correct with background noise', () => {
    const rate = 48000;
    const audio = synthVoice({ sampleRate: rate, durationSec: 0.6, f0: () => 180, noise: 0.03 });
    const hz = voicedHz(trackPitch(audio, rate));
    const good = hz.filter((v) => Math.abs(v - 180) < 5).length;
    expect(good / hz.length).toBeGreaterThan(0.95);
  });
});
