import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** Plays a native recording from /audio. */
export function ListenButton({ name, disabled }: { name: string; disabled?: boolean }) {
  const { t } = useTranslation();
  const playing = useRef<HTMLAudioElement | null>(null);

  // Do not keep talking over the next word, or into the microphone.
  useEffect(() => () => playing.current?.pause(), [name, disabled]);

  const play = () => {
    playing.current?.pause();
    playing.current = new Audio(`/audio/${name}.mp3`);
    playing.current.play().catch((error: unknown) => console.error(error));
  };
  return (
    <button className="listen" onClick={play} disabled={disabled}>
      {t('tones.listen')}
    </button>
  );
}
