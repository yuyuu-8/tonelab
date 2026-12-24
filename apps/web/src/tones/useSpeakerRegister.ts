import {
  meanPitch,
  speakerCenter,
  TONES,
  type Contour,
  type PitchHistory,
  type Tone,
} from '@tonelab/pitch';
import { useCallback, useState } from 'react';

const STORAGE_KEY = 'tonelab.pitchHistory';
/** Recent takes per tone: enough to average out a bad one, few enough to follow the voice. */
const KEEP = 5;

function load(): PitchHistory {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    const history: PitchHistory = {};
    for (const tone of TONES) {
      const values = (stored as PitchHistory | null)?.[tone];
      if (Array.isArray(values))
        history[tone] = values.filter((v) => Number.isFinite(v) && v > 0).slice(-KEEP);
    }
    return history;
  } catch {
    return {}; // Blocked or corrupted storage: just calibrate again.
  }
}

/** Learns the middle of the speaker's range from ordinary practice, and remembers it. */
export function useSpeakerRegister() {
  const [history, setHistory] = useState(load);

  const add = useCallback((tone: Tone, contour: Contour) => {
    const hz = meanPitch(contour);
    if (hz === null) return;
    setHistory((old) => {
      const next = { ...old, [tone]: [...(old[tone] ?? []), hz].slice(-KEEP) };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Private mode or full storage: keep it for this visit only.
      }
      return next;
    });
  }, []);

  return {
    centerHz: speakerCenter(history),
    missing: TONES.filter((tone) => !history[tone]?.length),
    add,
  };
}
