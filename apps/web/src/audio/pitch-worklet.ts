/**
 * Runs on the audio rendering thread. Receives 128-sample blocks from the microphone,
 * tracks pitch, and posts compact frames to the main thread. Nothing here allocates per block
 * except the (rare) message to the main thread.
 */
import { PitchTracker, type PitchFrame } from '@tonelab/pitch';

export const PITCH_PROCESSOR = 'tonelab-pitch';

export interface PitchProcessorOptions {
  /** Also forward the raw microphone samples (diagnostics only: it costs messages and memory). */
  captureAudio?: boolean;
}

export type PitchMessage =
  { type: 'frames'; frames: PitchFrame[] } | { type: 'audio'; samples: Float32Array };

/** Raw audio is forwarded in chunks of this many samples (~0.1 s at 48 kHz). */
const AUDIO_CHUNK = 4800;

class PitchProcessor extends AudioWorkletProcessor {
  private readonly tracker = new PitchTracker(sampleRate);
  private readonly captureAudio: boolean;
  private chunk = new Float32Array(AUDIO_CHUNK);
  private filled = 0;

  constructor(options?: { processorOptions?: unknown }) {
    super();
    this.captureAudio = Boolean((options?.processorOptions as PitchProcessorOptions)?.captureAudio);
  }

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    const frames = this.tracker.push(channel);
    if (frames.length) this.port.postMessage({ type: 'frames', frames } satisfies PitchMessage);

    if (this.captureAudio) {
      for (let i = 0; i < channel.length; i++) {
        this.chunk[this.filled++] = channel[i]!;
        if (this.filled === AUDIO_CHUNK) {
          const samples = this.chunk;
          this.port.postMessage({ type: 'audio', samples } satisfies PitchMessage, [
            samples.buffer,
          ]);
          this.chunk = new Float32Array(AUDIO_CHUNK);
          this.filled = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor(PITCH_PROCESSOR, PitchProcessor);
