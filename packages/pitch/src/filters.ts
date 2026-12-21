/** Second-order low-pass filter (RBJ Audio EQ Cookbook), direct form I. */
export class BiquadLowpass {
  private readonly b0: number;
  private readonly b1: number;
  private readonly b2: number;
  private readonly a1: number;
  private readonly a2: number;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(sampleRate: number, cutoffHz: number, q = Math.SQRT1_2) {
    const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    this.b0 = (1 - cos) / 2 / a0;
    this.b1 = (1 - cos) / a0;
    this.b2 = (1 - cos) / 2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y =
      this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/**
 * Integer-factor downsampler with a 4th-order anti-aliasing low-pass in front.
 * Pitch lives below ~1 kHz, so 48 kHz → 16 kHz loses nothing we need and makes YIN ~9× cheaper.
 */
export class Decimator {
  readonly factor: number;
  readonly outputRate: number;
  private readonly stage1: BiquadLowpass;
  private readonly stage2: BiquadLowpass;
  private phase = 0;

  constructor(inputRate: number, targetRate: number) {
    this.factor = Math.max(1, Math.round(inputRate / targetRate));
    this.outputRate = inputRate / this.factor;
    const cutoff = Math.min(4000, 0.45 * this.outputRate);
    this.stage1 = new BiquadLowpass(inputRate, cutoff);
    this.stage2 = new BiquadLowpass(inputRate, cutoff);
  }

  /** Feeds samples in; calls `emit` for every output sample. */
  process(input: Float32Array, emit: (sample: number) => void): void {
    for (let i = 0; i < input.length; i++) {
      const y = this.stage2.process(this.stage1.process(input[i]!));
      if (this.phase === 0) emit(y);
      this.phase = (this.phase + 1) % this.factor;
    }
  }
}
