import { Decimator } from './filters.js';
import { Yin, type YinOptions } from './yin.js';

export interface PitchFrame {
  /** Time of the frame centre, seconds since the tracker started. */
  t: number;
  /** F0 in Hz, or null if the frame is unvoiced. Silence gating is left to the caller (see `rms`). */
  hz: number | null;
  /** Root-mean-square level of the frame, 0..1. */
  rms: number;
  aperiodicity: number;
}

export interface PitchTrackerOptions extends YinOptions {
  /** Rate YIN runs at after downsampling. */
  targetRate?: number;
  /** Analysis frame length in milliseconds. Must hold two periods of `minHz`. */
  frameMs?: number;
  /** Distance between frame starts in milliseconds. */
  hopMs?: number;
}

/**
 * Streaming F0 tracker: push audio blocks of any size, get pitch frames out every `hopMs`.
 * Designed for AudioWorklet blocks (128 samples), but works on whole recordings too.
 */
export class PitchTracker {
  readonly analysisRate: number;
  readonly frameSize: number;
  readonly hopSize: number;
  private readonly decimator: Decimator;
  private readonly yin: Yin;
  private readonly ring: Float32Array;
  private readonly frame: Float32Array;
  private writeIndex = 0;
  private total = 0;
  private sinceHop = 0;
  private pending: PitchFrame[] = [];

  constructor(inputRate: number, options: PitchTrackerOptions = {}) {
    const { targetRate = 16000, frameMs = 48, hopMs = 10, ...yinOptions } = options;
    this.decimator = new Decimator(inputRate, targetRate);
    this.analysisRate = this.decimator.outputRate;
    this.frameSize = Math.round((frameMs / 1000) * this.analysisRate);
    this.hopSize = Math.max(1, Math.round((hopMs / 1000) * this.analysisRate));
    this.yin = new Yin(this.analysisRate, this.frameSize, yinOptions);
    this.ring = new Float32Array(this.frameSize);
    this.frame = new Float32Array(this.frameSize);
  }

  /** Returns the frames completed by this block (often none, sometimes one or more). */
  push(block: Float32Array): PitchFrame[] {
    this.pending = [];
    this.decimator.process(block, this.onSample);
    return this.pending;
  }

  private readonly onSample = (sample: number): void => {
    this.ring[this.writeIndex] = sample;
    this.writeIndex = (this.writeIndex + 1) % this.frameSize;
    this.total++;
    this.sinceHop++;
    if (this.total >= this.frameSize && this.sinceHop >= this.hopSize) {
      this.sinceHop = 0;
      this.pending.push(this.analyse());
    }
  };

  private analyse(): PitchFrame {
    const { ring, frame, frameSize, writeIndex } = this;
    // Unroll the ring buffer, oldest sample first.
    const head = frameSize - writeIndex;
    frame.set(ring.subarray(writeIndex), 0);
    frame.set(ring.subarray(0, writeIndex), head);

    let energy = 0;
    for (let i = 0; i < frameSize; i++) energy += frame[i]! * frame[i]!;
    const rms = Math.sqrt(energy / frameSize);

    const { hz, aperiodicity } = this.yin.detect(frame);
    const t = (this.total - frameSize / 2) / this.analysisRate;
    return { t, hz, rms, aperiodicity };
  }
}

/** Convenience wrapper: track a whole recording at once. */
export function trackPitch(
  samples: Float32Array,
  sampleRate: number,
  options?: PitchTrackerOptions,
): PitchFrame[] {
  return new PitchTracker(sampleRate, options).push(samples);
}
