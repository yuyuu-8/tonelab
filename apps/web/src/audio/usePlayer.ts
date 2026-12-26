import { useEffect, useRef, useState } from 'react';

/** Plays a file from /audio; `failed` tells that it could not. */
export function usePlayer(file: string | null, disabled = false) {
  const playing = useRef<HTMLAudioElement | null>(null);
  const [failed, setFailed] = useState(false);

  // Fetched whole ahead of time: it starts at once, and the service worker keeps it for offline.
  // The player itself asks for ranges, and those cannot be stored.
  useEffect(() => {
    if (file) fetch(`/audio/${file}`).catch(() => {});
  }, [file]);

  // Do not keep talking over the next word, or into the microphone.
  useEffect(() => () => playing.current?.pause(), [file, disabled]);

  const play = () => {
    setFailed(false);
    playing.current?.pause();
    playing.current = new Audio(`/audio/${file}`);
    playing.current.play().catch((error: unknown) => {
      // Paused before it began, by another press or by leaving the page.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.error(error);
      setFailed(true);
    });
  };
  return { play, failed };
}
