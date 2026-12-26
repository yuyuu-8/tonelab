import { buildContour, scoreTone, type Tone } from '@tonelab/pitch';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListenButton } from '../audio/ListenButton';
import { useMicPitch } from '../audio/useMicPitch';
import { ContourCanvas } from './ContourCanvas';
import { useSpeakerRegister } from './useSpeakerRegister';

const TONES: { tone: Tone; hanzi: string; pinyin: string }[] = [
  { tone: 1, hanzi: '妈', pinyin: 'mā' },
  { tone: 2, hanzi: '麻', pinyin: 'má' },
  { tone: 3, hanzi: '马', pinyin: 'mǎ' },
  { tone: 4, hanzi: '骂', pinyin: 'mà' },
];

export function TonesPage() {
  const { t } = useTranslation();
  const [tone, setTone] = useState<Tone>(2);
  const register = useSpeakerRegister();
  const mic = useMicPitch({
    onFinish: ({ frames }) => register.add(tone, buildContour(frames)),
  });
  const recording = mic.status === 'recording' || mic.status === 'starting';

  const contour = useMemo(
    () => (mic.lastRecording ? buildContour(mic.lastRecording) : null),
    [mic.lastRecording],
  );

  // Re-score the same recording when another tone is picked.
  const comparison = useMemo(
    () => (contour ? scoreTone(contour, tone, register.centerHz) : null),
    [contour, tone, register.centerHz],
  );

  const toggle = () => {
    if (recording) mic.stop();
    else void mic.start();
  };

  const selected = TONES.find((x) => x.tone === tone)!;

  return (
    <section className="tones">
      <h1>{t('tones.title')}</h1>
      <p className="muted">{t('tones.hint')}</p>

      <div className="tone-picker" role="radiogroup" aria-label={t('tones.pick')}>
        {TONES.map(({ tone: tn, hanzi, pinyin }) => (
          <button
            key={tn}
            role="radio"
            aria-checked={tone === tn}
            className={tone === tn ? 'chip active' : 'chip'}
            onClick={() => setTone(tn)}
          >
            <span className="hanzi">{hanzi}</span>
            <span>{pinyin}</span>
            <span className="muted">{t('tones.toneN', { n: tn })}</span>
          </button>
        ))}
      </div>

      <ContourCanvas
        framesRef={mic.framesRef}
        recording={recording}
        plot={comparison}
        maxSeconds={mic.maxSeconds}
        label={
          comparison
            ? t('tones.canvasResult', { rise: comparison.rise.toFixed(1) })
            : t('tones.canvasEmpty')
        }
      />

      <div className="controls">
        <ListenButton file={`syllables/ma${tone}.mp3`} disabled={recording} />
        <button
          className={recording ? 'record on' : 'record'}
          onClick={toggle}
          data-testid="record"
          data-status={mic.status}
        >
          {recording ? t('tones.stop') : t('tones.record', { syllable: selected.pinyin })}
        </button>
        <span className="legend">
          <i className="swatch user" /> {t('tones.you')} <i className="swatch reference" />{' '}
          {t('tones.reference')}
        </span>
      </div>

      <div aria-live="polite" className="result">
        {mic.status === 'denied' && <p className="warn">{t('tones.denied')}</p>}
        {mic.status === 'error' && <p className="warn">{t('tones.error')}</p>}
        {contour && !comparison && <p className="warn">{t('tones.noVoice')}</p>}
        {comparison && (
          <>
            <p
              data-testid="result"
              data-rise={comparison.rise.toFixed(2)}
              data-distance={comparison.distance.toFixed(2)}
              data-closest={comparison.closest}
            >
              <strong>{t(`tones.verdict.${comparison.verdict}`)}</strong>{' '}
              {comparison.verdict === 'off' &&
                comparison.closest !== tone &&
                t('tones.soundsLike', { n: comparison.closest })}{' '}
              {comparison.advice && t(`tones.advice.${comparison.advice}`)}
            </p>
            {!comparison.calibrated && (
              <p className="muted" data-testid="calibration">
                {t('tones.calibration', { tones: register.missing.join(', ') })}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
