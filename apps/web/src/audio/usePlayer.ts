import { useEffect, useRef, useState } from 'react';

/** By this time a working player is well past the beginning. */
const STALL_MS = 1500;

/** Plays a file from /audio; `problem` tells why it could not. */
export function usePlayer(file: string | null, disabled = false) {
  const playing = useRef<HTMLAudioElement | null>(null);
  const [problem, setProblem] = useState<'failed' | 'stalled' | null>(null);

  // Fetched whole ahead of time: it starts at once, and the service worker keeps it for offline.
  // The player itself asks for ranges, and those cannot be stored.
  useEffect(() => {
    if (file) fetch(`/audio/${file}`).catch(() => {});
  }, [file]);

  // Do not keep talking over the next word, or into the microphone.
  useEffect(() => () => playing.current?.pause(), [file, disabled]);

  const play = () => {
    setProblem(null);
    playing.current?.pause();
    const audio = new Audio(`/audio/${file}`);
    playing.current = audio;
    const watch = () =>
      setTimeout(() => {
        // "Playing", yet the clock stands still: the system's audio has hung.
        if (!audio.paused && audio.readyState >= 3 && audio.currentTime < 0.1)
          setProblem('stalled');
      }, STALL_MS);
    audio.play().then(watch, (error: unknown) => {
      // Paused before it began, by another press or by leaving the page.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.error(error);
      setProblem('failed');
    });
  };
  return { play, problem };
}
