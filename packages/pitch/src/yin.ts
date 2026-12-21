/**
 * YIN fundamental-frequency estimator (de Cheveigné & Kawahara, 2002).
 *
 * Buffers are allocated once per instance so the hot path does not allocate:
 * this matters inside an AudioWorklet, where GC pauses cause audible glitches.
 */
export interface YinOptions {
  /** Lowest F0 to look for, Hz. Sets the largest lag, so it also sets the minimum frame length. */
  minHz?: number;
  /** Highest F0 to look for, Hz. */
  maxHz?: number;
  /** Absolute threshold on the cumulative mean normalized difference (step 4 of the paper). */
  threshold?: number;
  /** Frames whose best CMND value is above this are reported as unvoiced. */
  maxAperiodicity?: number;
}

export interface YinResult {
  /** Estimated F0 in Hz, or null when the frame is not periodic enough. */
  hz: number | null;
  /** CMND value at the chosen lag: 0 is perfectly periodic, ~1 is noise. */
  aperiodicity: number;
}

export class Yin {
  readonly sampleRate: number;
  readonly frameSize: number;
  private readonly tauMin: number;
  private readonly tauMax: number;
  private readonly window: number;
  private readonly threshold: number;
  private readonly maxAperiodicity: number;
  private readonly cmnd: Float32Array;

  constructor(sampleRate: number, frameSize: number, options: YinOptions = {}) {
    const { minHz = 70, maxHz = 500, threshold = 0.15, maxAperiodicity = 0.35 } = options;
    this.sampleRate = sampleRate;
    this.frameSize = frameSize;
    this.tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
    this.tauMax = Math.ceil(sampleRate / minHz);
    // The CMND loop reads lag tauMax + 1 (for interpolation), so leave room for it.
    this.window = frameSize - this.tauMax - 1;
    if (this.window < this.tauMax) {
      throw new Error(
        `YIN frame of ${frameSize} samples is too short for ${minHz} Hz at ${sampleRate} Hz: ` +
          `need at least ${2 * this.tauMax}.`,
      );
    }
    this.threshold = threshold;
    this.maxAperiodicity = maxAperiodicity;
    this.cmnd = new Float32Array(this.tauMax + 2);
  }

  /** Analyse one frame of exactly `frameSize` samples. */
  detect(frame: Float32Array): YinResult {
    const { tauMin, tauMax, window: w, cmnd } = this;

    // Steps 2–3: difference function and its cumulative mean normalization, fused.
    cmnd[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let sum = 0;
      for (let j = 0; j < w; j++) {
        const delta = frame[j]! - frame[j + tau]!;
        sum += delta * delta;
      }
      runningSum += sum;
      cmnd[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
    }

    // Step 4: first dip under the threshold, walked down to its local minimum.
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (cmnd[tau]! < this.threshold) {
        while (tau + 1 <= tauMax && cmnd[tau + 1]! < cmnd[tau]!) tau++;
        best = tau;
        break;
      }
    }
    // No dip under the threshold: fall back to the global minimum.
    if (best < 0) {
      best = tauMin;
      for (let tau = tauMin + 1; tau <= tauMax; tau++) {
        if (cmnd[tau]! < cmnd[best]!) best = tau;
      }
    }

    const aperiodicity = cmnd[best]!;
    if (aperiodicity > this.maxAperiodicity) return { hz: null, aperiodicity };

    // Step 5: parabolic interpolation for sub-sample lag precision.
    const a = cmnd[best - 1]!;
    const b = cmnd[best]!;
    const c = cmnd[best + 1]!;
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
    const tau = best + (Math.abs(shift) < 1 ? shift : 0);

    return { hz: this.sampleRate / tau, aperiodicity };
  }
}
