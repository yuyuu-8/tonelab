/**
 * Runs on the audio rendering thread. Receives 128-sample blocks from the microphone,
 * tracks pitch, and posts compact frames to the main thread. Nothing here allocates per block
 * except the (rare) message to the main thread.
 */
import { PitchTracker, type PitchFrame } from '@tonelab/pitch';

export const PITCH_PROCESSOR = 'tonelab-pitch';

export interface PitchMessage {
  type: 'frames';
  frames: PitchFrame[];
}

class PitchProcessor extends AudioWorkletProcessor {
  private readonly tracker = new PitchTracker(sampleRate);

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (channel) {
      const frames = this.tracker.push(channel);
      if (frames.length) this.port.postMessage({ type: 'frames', frames } satisfies PitchMessage);
    }
    return true;
  }
}

registerProcessor(PITCH_PROCESSOR, PitchProcessor);
