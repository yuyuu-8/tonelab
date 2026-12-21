import type { PitchFrame } from '@tonelab/pitch';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PitchMessage } from './pitch-worklet';
import workletUrl from './pitch-worklet.ts?worker&url';

export type MicStatus = 'idle' | 'starting' | 'recording' | 'denied' | 'error';

/** Must match PITCH_PROCESSOR in the worklet; not imported to keep the worklet out of the main bundle. */
const PROCESSOR_NAME = 'tonelab-pitch';
/** Hard stop so a forgotten recording does not grow forever. */
const MAX_RECORDING_SEC = 4;

interface Session {
  context: AudioContext;
  stream: MediaStream;
  node: AudioWorkletNode;
}

/**
 * Microphone → AudioWorklet pitch tracker.
 *
 * Frames are collected into a ref, not React state: they arrive 100 times a second and
 * the canvas reads them in its own animation loop, so re-rendering React per frame would be waste.
 */
export function useMicPitch() {
  const [status, setStatus] = useState<MicStatus>('idle');
  /** Snapshot of the frames of the last finished recording, for rendering results. */
  const [lastRecording, setLastRecording] = useState<PitchFrame[] | null>(null);
  const framesRef = useRef<PitchFrame[]>([]);
  const sessionRef = useRef<Session | null>(null);

  /**
   * Bumped by every start and stop. A start that finds the counter moved while it was awaiting
   * (the user pressed Stop during permission prompt or worklet loading) tears itself down.
   */
  const attemptRef = useRef(0);

  const stop = useCallback(() => {
    attemptRef.current++;
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) {
      release(session.context, session.stream, session.node);
      setLastRecording([...framesRef.current]);
    }
    setStatus((s) => (s === 'recording' || s === 'starting' ? 'idle' : s));
  }, []);

  const start = useCallback(async () => {
    if (sessionRef.current) return;
    const attempt = ++attemptRef.current;
    const cancelled = () => attempt !== attemptRef.current;
    setStatus('starting');
    setLastRecording(null);
    framesRef.current = [];

    // Create the context synchronously, inside the click: Safari only starts audio from a user gesture.
    const context = new AudioContext({ latencyHint: 'interactive' });
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // Browser voice processing reshapes the signal; we want the raw voice.
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      if (cancelled()) return release(context, stream);
      await context.audioWorklet.addModule(workletUrl);
      if (cancelled()) return release(context, stream);

      const source = context.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(context, PROCESSOR_NAME, { numberOfOutputs: 0 });
      node.port.onmessage = (event: MessageEvent<PitchMessage>) => {
        if (event.data.type !== 'frames') return;
        framesRef.current.push(...event.data.frames);
        if (framesRef.current.at(-1)!.t > MAX_RECORDING_SEC) stop();
      };
      source.connect(node);
      await context.resume();
      if (cancelled()) return release(context, stream, node);

      sessionRef.current = { context, stream, node };
      setStatus('recording');
    } catch (error) {
      release(context, stream);
      if (cancelled()) return;
      console.error(error);
      setStatus(
        error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'error',
      );
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { status, start, stop, framesRef, lastRecording, maxSeconds: MAX_RECORDING_SEC };
}

function release(context: AudioContext, stream?: MediaStream, node?: AudioWorkletNode): void {
  if (node) {
    node.port.onmessage = null;
    node.disconnect();
  }
  stream?.getTracks().forEach((t) => t.stop());
  if (context.state !== 'closed') void context.close();
}
