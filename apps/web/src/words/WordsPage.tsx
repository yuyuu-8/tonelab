import { buildContour, scoreWord, type ToneScore } from '@tonelab/pitch';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListenButton } from '../audio/ListenButton';
import { useMicPitch } from '../audio/useMicPitch';
import { ContourCanvas } from '../tones/ContourCanvas';
import { useSpeakerRegister } from '../tones/useSpeakerRegister';
import { CHANGING, groupOf, recordingFor, spokenOf, WORDS, type PracticeWord } from './words';

function Choice({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [value: string, text: string, name?: string])[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="tone-choice">
      <span className="muted">{label}</span>
      <div role="radiogroup" aria-label={label}>
        {options.map(([option, text, name]) => (
          <button
            key={option}
            role="radio"
            aria-checked={option === value}
            aria-label={name}
            className={option === value ? 'chip active' : 'chip'}
            onClick={() => onChange(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function WordsPage() {
  const { t } = useTranslation();
  const [word, setWord] = useState(WORDS[0]!);
  const group = groupOf(word);
  const words = WORDS.filter((w) => groupOf(w) === group);
  const changing = group === CHANGING;
  const [first, second] = changing ? [CHANGING, ''] : [group[0]!, group[1]!];
  const openGroup = (wanted: string) => setWord(WORDS.find((w) => groupOf(w) === wanted)!);
  const tones = ['1', '2', '3', '4'].map((n) => [n, n, t('tones.toneN', { n })] as const);

  // On a phone the words are one scrolling line: keep the chosen one in sight, but not by moving
  // the page, as scrollIntoView would.
  const picker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const line = picker.current;
    const chip = line?.querySelector<HTMLElement>('[aria-checked=true]');
    if (line && chip) line.scrollLeft = chip.offsetLeft - (line.clientWidth - chip.offsetWidth) / 2;
  }, [word]);

  return (
    <section className="tones">
      <h1>{t('words.title')}</h1>
      <p className="muted">{t('words.hint')}</p>
      <Choice
        label={t('words.first')}
        options={[...tones, [CHANGING, '不, 一']]}
        value={first}
        onChange={(tone) => openGroup(tone === CHANGING ? CHANGING : tone + (second || '1'))}
      />
      {!changing && (
        <Choice
          label={t('words.second')}
          options={[...tones, ['5', t('words.light')]]}
          value={second}
          onChange={(tone) => openGroup(first + tone)}
        />
      )}
      <div ref={picker} className="word-picker" role="radiogroup" aria-label={t('words.pick')}>
        {words.map((w) => (
          <button
            key={w.hanzi}
            role="radio"
            aria-checked={w === word}
            aria-label={`${w.hanzi} ${w.pinyin.join('')}`}
            className={w === word ? 'chip active' : 'chip'}
            onClick={() => setWord(w)}
          >
            <span className="hanzi">{w.hanzi}</span>
          </button>
        ))}
      </div>
      {/* The key drops the previous word's recording and result. */}
      <WordTrainer
        key={word.hanzi}
        word={word}
        onNext={() => setWord(WORDS[(WORDS.indexOf(word) + 1) % WORDS.length]!)}
        onRandom={() => {
          const others = WORDS.filter((w) => w !== word);
          setWord(others[Math.floor(Math.random() * others.length)]!);
        }}
      />
    </section>
  );
}

function WordTrainer({
  word,
  onNext,
  onRandom,
}: {
  word: PracticeWord;
  onNext: () => void;
  onRandom: () => void;
}) {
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
        <ListenButton file={recordingFor(word)} disabled={recording} />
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
        <button className="listen" onClick={onRandom} disabled={recording}>
          {t('words.random')}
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
