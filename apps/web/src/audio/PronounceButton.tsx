import { parseRecordings, recordingOf, type Recordings } from '@tonelab/reading';
import recordingsUrl from '@tonelab/reading/recordings.txt?url';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { speak, useDeviceVoice } from './deviceVoice';
import { usePlayer } from './usePlayer';

let loading: Promise<Recordings> | null = null;
function loadRecordings(): Promise<Recordings> {
  loading ??= fetch(recordingsUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`${recordingsUrl}: ${response.status}`);
      return response.text();
    })
    .then(parseRecordings);
  loading.catch(() => (loading = null)); // Let the next card try again.
  return loading;
}

/**
 * Says one reading of a word: a native recording or, for a word with a single reading, the voice of
 * the device. Shows nothing when neither is there.
 */
export function PronounceButton({
  word,
  pinyin,
  single,
}: {
  word: string;
  pinyin: string;
  /** A device voice picks a reading itself, so it is only asked when there is nothing to pick. */
  single: boolean;
}) {
  const { t } = useTranslation();
  const [recordings, setRecordings] = useState<Recordings | null>(null);
  useEffect(() => {
    let current = true;
    loadRecordings().then(
      (found) => current && setRecordings(found),
      () => current && setRecordings(new Map()),
    );
    return () => {
      current = false;
    };
  }, []);
  const voice = useDeviceVoice();
  const file = recordings && recordingOf(recordings, word, pinyin);
  const { play, problem } = usePlayer(file);
  const synthetic = single ? voice : null;

  if (!recordings || (!file && !synthetic)) return null;
  return (
    <>
      <button
        className="pronounce"
        aria-label={t('audio.pronounce', { pinyin })}
        onClick={() => (file ? play() : speak(word, synthetic!))}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
          <path
            d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {problem && (
        <small className="warn" role="alert">
          {t(`audio.${problem}`)}
        </small>
      )}
      {!file && <small className="muted">{t('audio.deviceVoice')}</small>}
    </>
  );
}
