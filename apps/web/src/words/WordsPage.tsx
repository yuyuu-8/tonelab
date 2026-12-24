import { buildContour, scoreWord, type ToneScore } from '@tonelab/pitch';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListenButton } from '../audio/ListenButton';
import { useMicPitch } from '../audio/useMicPitch';
import { ContourCanvas } from '../tones/ContourCanvas';
import { useSpeakerRegister } from '../tones/useSpeakerRegister';
import { spokenOf, WORDS, type PracticeWord } from './words';

export function WordsPage() {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const word = WORDS[index]!;
  return (
    <section className="tones">
      <h1>{t('words.title')}</h1>
      <p className="muted">{t('words.hint')}</p>
      <div className="word-picker" role="radiogroup" aria-label={t('words.pick')}>
        {WORDS.map((w, i) => (
          <button
            key={w.hanzi}
            role="radio"
            aria-checked={i === index}
            aria-label={`${w.hanzi} ${w.pinyin.join('')}`}
            className={i === index ? 'chip active' : 'chip'}
            onClick={() => setIndex(i)}
          >
            <span className="hanzi">{w.hanzi}</span>
          </button>
        ))}
      </div>
      {/* The key drops the previous word's recording and result. */}
      <WordTrainer
        key={word.hanzi}
        word={word}
        onNext={() => setIndex((index + 1) % WORDS.length)}
      />
    </section>
  );
}

function WordTrainer({ word, onNext }: { word: PracticeWord; onNext: () => void }) {
  const { t, i18n } = useTranslation();
  const { centerHz } = useSpeakerRegister();
  const mic = useMicPitch({ autoStop: true });
  const recording = mic.status === 'recording' || mic.status === 'starting';
  const spoken = useMemo(() => spokenOf(word), [word]);
  const hasSandhi = spoken.join('') !== word.tones;

  const result = useMemo(() => {
    if (!mic.lastRecording) return null;
    const contour = buildContour(mic.lastRecording);
    return { score: scoreWord(mic.lastRecording, contour, spoken, centerHz) };
  }, [mic.lastRecording, spoken, centerHz]);
  const score = result?.score ?? null;

  // One thing to fix at a time: only the syllable furthest from its tone gets advice.
  const worst = score?.syllables.reduce<ToneScore | null>(
    (a, b) => (b && b.verdict !== 'great' && (!a || b.distance > a.distance) ? b : a),
    null,
  );

  const toggle = () => {
    if (recording) mic.stop();
    else void mic.start();
  };

  return (
    <>
      <p className="word-prompt">
        <span className="hanzi">{word.hanzi}</span> {word.pinyin.join('')}
        <span className="muted"> · {i18n.resolvedLanguage === 'ru' ? word.ru : word.en}</span>
      </p>
      {hasSandhi && (
        <p className="muted">{t('words.sandhi', { from: word.tones, to: spoken.join('') })}</p>
      )}

      <ContourCanvas
        framesRef={mic.framesRef}
        recording={recording}
        plot={score?.plot ?? null}
        maxSeconds={mic.maxSeconds}
        label={score ? t('words.canvasResult') : t('tones.canvasEmpty')}
      />

      <div className="controls">
        <ListenButton name={word.audio} disabled={recording} />
        <button
          className={recording ? 'record on' : 'record'}
          onClick={toggle}
          data-testid="record"
          data-status={mic.status}
        >
          {recording ? t('tones.stop') : t('tones.record', { syllable: word.pinyin.join('') })}
        </button>
        <button className="listen" onClick={onNext} disabled={recording}>
          {t('words.next')}
        </button>
        <span className="legend">
          <i className="swatch user" /> {t('tones.you')} <i className="swatch reference" />{' '}
          {t('tones.reference')}
        </span>
      </div>

      <div aria-live="polite" className="result">
        {mic.status === 'denied' && <p className="warn">{t('tones.denied')}</p>}
        {mic.status === 'error' && <p className="warn">{t('tones.error')}</p>}
        {result && !score && <p className="warn">{t('tones.noVoice')}</p>}
        {score && !score.separated && <p data-testid="unsplit">{t('words.unsplit')}</p>}
        {score?.separated && (
          <ul className="syllables">
            {score.syllables.map((s, i) => (
              <li
                key={i}
                className={`syllable ${s?.verdict ?? 'ungraded'}`}
                data-testid="syllable"
                data-verdict={s?.verdict ?? 'ungraded'}
              >
                <span className="hanzi">{[...word.hanzi][i]}</span>{' '}
                <span className="muted">
                  {spoken[i] === 5 ? t('words.neutral') : t('tones.toneN', { n: spoken[i] })}
                </span>
                <br />
                {s ? (
                  <>
                    <strong>{t(`tones.verdict.${s.verdict}`)}</strong>{' '}
                    {s.verdict === 'off' &&
                      s.closest !== s.tone &&
                      t('tones.soundsLike', { n: s.closest })}{' '}
                    {s === worst && s.advice && t(`tones.advice.${s.advice}`)}
                  </>
                ) : (
                  t(spoken[i] === 5 ? 'words.neutralUngraded' : 'words.unmeasured')
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
