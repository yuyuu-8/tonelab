import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MicStatus } from './useMicPitch';

/** Longer than the microphone needs by itself, so the browser must be asking for permission. */
const ASKING_MS = 1200;

/** Says why there is no recording; `noVoice` when there is one without speech. */
export function MicMessage({
  status,
  dead,
  noVoice,
}: {
  status: MicStatus;
  dead: boolean;
  noVoice: boolean;
}) {
  const { t } = useTranslation();
  if (status === 'starting') return <Asking />;
  if (status === 'denied') return <p className="warn">{t('tones.denied')}</p>;
  if (status === 'error') return <p className="warn">{t('tones.error')}</p>;
  if (status === 'stalled') return <p className="warn">{t('audio.stalled')}</p>;
  if (status === 'idle' && dead) return <p className="warn">{t('tones.dead')}</p>;
  return noVoice ? <p className="warn">{t('tones.noVoice')}</p> : null;
}

function Asking() {
  const { t } = useTranslation();
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), ASKING_MS);
    return () => clearTimeout(timer);
  }, []);
  return late ? <p>{t('tones.asking')}</p> : null;
}
