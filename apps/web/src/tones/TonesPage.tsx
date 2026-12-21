import { buildContour, compareToTone, type Contour, type Tone } from '@tonelab/pitch';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMicPitch } from '../audio/useMicPitch';
import { ContourCanvas } from './ContourCanvas';

const TONES: { tone: Tone; hanzi: string; pinyin: string }[] = [
  { tone: 1, hanzi: '妈', pinyin: 'mā' },
  { tone: 2, hanzi: '麻', pinyin: 'má' },
  { tone: 3, hanzi: '马', pinyin: 'mǎ' },
  { tone: 4, hanzi: '骂', pinyin: 'mà' },
];

/** RMSE thresholds in semitones. Rough until per-syllable scoring lands. */
const verdictKey = (rmse: number) => (rmse < 1.5 ? 'great' : rmse < 3 ? 'close' : 'off');

export function TonesPage() {
  const { t } = useTranslation();
  const [tone, setTone] = useState<Tone>(2);
  const [contour, setContour] = useState<Contour | null>(null);
  const mic = useMicPitch();
  const recording = mic.status === 'recording' || mic.status === 'starting';

  // When a recording ends (button or time limit), turn its frames into a contour.
  useEffect(() => {
    if (mic.status === 'idle' && mic.framesRef.current.length) {
      setContour(buildContour(mic.framesRef.current));
    }
  }, [mic.status, mic.framesRef]);

  // Re-score the same recording when another tone is picked.
  const comparison = useMemo(() => (contour ? compareToTone(contour.points, tone) : null), [contour, tone]);

  const toggle = () => {
    if (recording) mic.stop();
    else {
      setContour(null);
      void mic.start();
    }
  };

  const selected = TONES.find((x) => x.tone === tone)!;
  const verdict = comparison ? verdictKey(comparison.rmse) : null;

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
        comparison={comparison}
        maxSeconds={mic.maxSeconds}
        label={comparison ? t('tones.canvasResult', { rise: comparison.rise.toFixed(1) }) : t('tones.canvasEmpty')}
      />

      <div className="controls">
        <button className={recording ? 'record on' : 'record'} onClick={toggle} data-testid="record" data-status={mic.status}>
          {recording ? t('tones.stop') : t('tones.record', { syllable: selected.pinyin })}
        </button>
        <span className="legend">
          <i className="swatch user" /> {t('tones.you')} <i className="swatch reference" /> {t('tones.reference')}
        </span>
      </div>

      <div aria-live="polite" className="result">
        {mic.status === 'denied' && <p className="warn">{t('tones.denied')}</p>}
        {mic.status === 'error' && <p className="warn">{t('tones.error')}</p>}
        {contour && !comparison && <p className="warn">{t('tones.noVoice')}</p>}
        {comparison && verdict && (
          <p data-testid="result" data-rise={comparison.rise.toFixed(2)} data-rmse={comparison.rmse.toFixed(2)}>
            <strong>{t(`tones.verdict.${verdict}`)}</strong>{' '}
            {t('tones.details', { rmse: comparison.rmse.toFixed(1), rise: (comparison.rise > 0 ? '+' : '') + comparison.rise.toFixed(1) })}
          </p>
        )}
      </div>
    </section>
  );
}
