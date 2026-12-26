import type { PitchFrame } from '@tonelab/pitch';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PitchMessage, PitchProcessorOptions } from './pitch-worklet';
import workletUrl from './pitch-worklet.ts?worker&url';

export type MicStatus = 'idle' | 'starting' | 'recording' | 'denied' | 'error' | 'stalled';

/** Must match PITCH_PROCESSOR in the worklet; not imported to keep the worklet out of the main bundle. */
const PROCESSOR_NAME = 'tonelab-pitch';
/** Hard stop so a forgotten recording does not grow forever. */
const MAX_RECORDING_SEC = 4;

/** Auto-stop: this many voiced frames count as "the user has spoken"… */
const MIN_VOICED_FRAMES = 8;
/** …and this many quiet frames after them (0.45 s) as "and has finished". */
const TRAILING_SILENCE_FRAMES = 45;
const VOICED_RMS = 0.01;
/** Even a quiet room is louder; below this the microphone is off or muted. */
const DEAD_RMS = 1e-5;
/** The audio engine starts in a fraction of a second, or, when the system has hung, never. */
const START_TIMEOUT_MS = 5000;

/** Frames come every 10 ms. None for this long means that the system's audio has hung. */
const FIRST_FRAME_MS = 2000;

function inTime<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Audio engine did not start')), START_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

interface Session {
  context: AudioContext;
  stream: MediaStream;
  node: AudioWorkletNode;
}

export interface FinishedRecording {
  frames: PitchFrame[];
  /** Raw microphone samples; empty unless `captureAudio` is on. */
  audio: Float32Array;
  sampleRate: number;
  deviceLabel: string;
}

export interface MicPitchOptions {
  /** Stop by itself once the speaker has gone quiet. */
  autoStop?: boolean;
  /** Keep the raw audio of each recording (diagnostics). */
  captureAudio?: boolean;
  /** Called once per finished recording, from the event that ended it. */
  onFinish?: (recording: FinishedRecording) => void;
}

/**
 * Microphone → AudioWorklet pitch tracker.
 *
 * Frames are collected into a ref, not React state: they arrive 100 times a second and
 * the canvas reads them in its own animation loop, so re-rendering React per frame would be waste.
 */
export function useMicPitch(options: MicPitchOptions = {}) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const audioRef = useRef<Float32Array[]>([]);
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
      const frames = [...framesRef.current];
      setLastRecording(frames);
      optionsRef.current.onFinish?.({
        frames,
        audio: concat(audioRef.current),
        sampleRate: session.context.sampleRate,
        deviceLabel: session.stream.getAudioTracks()[0]?.label ?? '',
      });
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
    audioRef.current = [];
    let voiced = 0;
    let trailingSilence = 0;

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
      await inTime(context.audioWorklet.addModule(workletUrl));
      if (cancelled()) return release(context, stream);

      const source = context.createMediaStreamSource(stream);
      const processorOptions: PitchProcessorOptions = {
        captureAudio: optionsRef.current.captureAudio,
      };
      const node = new AudioWorkletNode(context, PROCESSOR_NAME, {
        numberOfOutputs: 0,
        processorOptions,
      });
      node.port.onmessage = (event: MessageEvent<PitchMessage>) => {
        if (event.data.type === 'audio') {
          audioRef.current.push(event.data.samples);
          return;
        }
        framesRef.current.push(...event.data.frames);
        for (const frame of event.data.frames) {
          if (frame.hz !== null && frame.rms >= VOICED_RMS) {
            voiced++;
            trailingSilence = 0;
          } else trailingSilence++;
        }
        const spoken = voiced >= MIN_VOICED_FRAMES && trailingSilence >= TRAILING_SILENCE_FRAMES;
        if (framesRef.current.at(-1)!.t > MAX_RECORDING_SEC) stop();
        else if (optionsRef.current.autoStop && spoken) stop();
      };
      source.connect(node);
      await inTime(context.resume());
      if (cancelled()) return release(context, stream, node);

      const session = { context, stream, node };
      sessionRef.current = session;
      setStatus('recording');
      setTimeout(() => {
        if (sessionRef.current !== session || framesRef.current.length) return;
        attemptRef.current++;
        sessionRef.current = null;
        release(context, session.stream, node);
        setStatus('stalled');
      }, FIRST_FRAME_MS);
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

  /** The microphone was on, but gave nothing at all, not even noise. */
  const dead = lastRecording !== null && lastRecording.every((f) => f.rms < DEAD_RMS);
  return { status, dead, start, stop, framesRef, lastRecording, maxSeconds: MAX_RECORDING_SEC };
}

function concat(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function release(context: AudioContext, stream?: MediaStream, node?: AudioWorkletNode): void {
  if (node) {
    node.port.onmessage = null;
    node.disconnect();
  }
  stream?.getTracks().forEach((t) => t.stop());
  if (context.state !== 'closed') void context.close();
}
