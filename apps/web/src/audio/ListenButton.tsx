import { useTranslation } from 'react-i18next';
import { usePlayer } from './usePlayer';

/** Plays a native recording from /audio. */
export function ListenButton({ file, disabled }: { file: string; disabled?: boolean }) {
  const { t } = useTranslation();
  const { play, failed } = usePlayer(file, disabled);
  return (
    <>
      <button className="listen" onClick={play} disabled={disabled}>
        {t('tones.listen')}
      </button>
      {failed && (
        <span className="warn" role="alert">
          {t('audio.failed')}
        </span>
      )}
    </>
  );
}
