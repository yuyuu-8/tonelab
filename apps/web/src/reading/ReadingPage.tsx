import { analyze, coverage, HSK_LEVELS, type HskLevel, type Lexicon } from '@tonelab/reading';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { contextOf } from '../review/context';
import { AnnotatedText, bucketOf } from './AnnotatedText';
import {
  canSimplify,
  MAX_SIMPLIFY,
  requestSimplified,
  type Simplified,
  type SimplifyError,
} from './api';
import { loadLexicon } from './dictionary';
import { useStored } from './useStored';
import { WordCard } from './WordCard';

const MAX_TEXT = 10_000;
const SAMPLE =
  '近年来，越来越多的年轻人离开大城市，回到家乡创业。李明原本在上海一家公司担任工程师，收入颇丰。三年前，他毅然辞职，回到云南种植咖啡。\n起初，亲友纷纷质疑他的抉择。如今，他的咖啡已经远销欧洲。';
const BUCKETS = ['1', '2', '3', '4', '5', '6', 'x', 'n'];

export function ReadingPage() {
  const { t } = useTranslation();
  const [text, setText] = useStored('tonelab.readingText', '');
  const [storedLevel, setStoredLevel] = useStored('tonelab.readingLevel', '4');
  const target = HSK_LEVELS.find((l) => String(l) === storedLevel) ?? 4;
  const [reading, setReading] = useState(false);
  const [lexicon, setLexicon] = useState<Lexicon | 'error' | null>(null);
  const [simplifyOn, setSimplifyOn] = useState<boolean | null>(null);

  useEffect(() => {
    let current = true;
    void canSimplify().then((on) => current && setSimplifyOn(on));
    return () => {
      current = false;
    };
  }, []);

  const open = (value: string) => {
    setText(value);
    setReading(true);
    if (lexicon && lexicon !== 'error') return;
    setLexicon(null);
    loadLexicon().then(setLexicon, () => setLexicon('error'));
  };

  return (
    <section>
      <h1>{t('reading.title')}</h1>
      <p className="muted">{t('reading.hint')}</p>
      <div className="level-picker" role="radiogroup" aria-label={t('reading.pickLevel')}>
        {HSK_LEVELS.map((level) => (
          <button
            key={level}
            role="radio"
            aria-checked={level === target}
            className={level === target ? 'chip active' : 'chip'}
            onClick={() => setStoredLevel(String(level))}
          >
            HSK {level}
          </button>
        ))}
      </div>

      {!reading && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) open(text);
          }}
        >
          <textarea
            className="source"
            lang="zh-Hans"
            rows={8}
            maxLength={MAX_TEXT}
            aria-label={t('reading.input')}
            placeholder={t('reading.input')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="controls">
            <button className="record" disabled={!text.trim()}>
              {t('reading.analyze')}
            </button>
            <button type="button" className="listen" onClick={() => open(SAMPLE)}>
              {t('reading.sample')}
            </button>
          </div>
        </form>
      )}

      {reading && lexicon === null && <p role="status">{t('reading.loading')}</p>}
      {reading && lexicon === 'error' && (
        <p className="warn" role="alert">
          {t('reading.dictionaryError')}{' '}
          <button className="listen" onClick={() => open(text)}>
            {t('reading.retry')}
          </button>
        </p>
      )}
      {reading && lexicon && lexicon !== 'error' && (
        // A rewrite belongs to one text and one level, so a change of either starts over.
        <Reader
          key={target}
          text={text}
          target={target}
          lexicon={lexicon}
          simplifyOn={simplifyOn}
          onEdit={() => setReading(false)}
        />
      )}
    </section>
  );
}

function Reader({
  text,
  target,
  lexicon,
  simplifyOn,
  onEdit,
}: {
  text: string;
  target: HskLevel;
  lexicon: Lexicon;
  /** null until the server has answered. */
  simplifyOn: boolean | null;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const [simplified, setSimplified] = useState<Simplified | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [status, setStatus] = useState<'idle' | 'busy' | SimplifyError>('idle');
  const [picked, setPicked] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const shown = simplified && !showOriginal ? simplified.text : text;
  const tokens = useMemo(() => analyze(shown, lexicon), [shown, lexicon]);
  const stats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { level } of tokens)
      if (level) counts.set(bucketOf(level), (counts.get(bucketOf(level)) ?? 0) + 1);
    return { counts, ...coverage(tokens, target) };
  }, [tokens, target]);

  const simplify = async () => {
    const controller = new AbortController();
    request.current = controller;
    setStatus('busy');
    const result = await requestSimplified(text.trim(), target, controller.signal);
    if (controller.signal.aborted) return;
    if (typeof result === 'string') return setStatus(result);
    setStatus('idle');
    setSimplified(result);
    setShowOriginal(false);
    setPicked(null);
  };

  const pickedToken = picked === null ? null : tokens[picked];
  const tooLong = text.trim().length > MAX_SIMPLIFY;
  return (
    <div onKeyDown={(e) => e.key === 'Escape' && setPicked(null)}>
      <p data-testid="coverage">
        {stats.words
          ? t('reading.coverage', { percent: Math.floor(stats.share * 100), level: target })
          : t('reading.noChinese')}
      </p>
      <AnnotatedText tokens={tokens} target={target} onPick={setPicked} />
      <ul className="level-legend">
        {BUCKETS.filter((b) => stats.counts.has(b)).map((b) => (
          <li key={b}>
            <i data-level={b} /> {t(`reading.bucket.${b}`)}: {stats.counts.get(b)}
          </li>
        ))}
      </ul>

      <div className="controls">
        {simplified ? (
          <button
            className="record"
            onClick={() => {
              setShowOriginal(!showOriginal);
              setPicked(null);
            }}
          >
            {t(showOriginal ? 'reading.showSimplified' : 'reading.showOriginal')}
          </button>
        ) : (
          simplifyOn && (
            <button
              className="record"
              onClick={() => void simplify()}
              disabled={status === 'busy' || tooLong || !stats.words}
            >
              {status === 'busy'
                ? t('reading.simplifying')
                : t('reading.simplify', { level: target })}
            </button>
          )
        )}
        <button className="listen" onClick={onEdit}>
          {t('reading.edit')}
        </button>
      </div>
      <div aria-live="polite" className="muted">
        {simplifyOn === false && <p>{t('reading.simplifyOff')}</p>}
        {simplifyOn && tooLong && <p>{t('reading.tooLong', { max: MAX_SIMPLIFY })}</p>}
        {status !== 'idle' && status !== 'busy' && (
          <p className="warn">{t(`reading.error.${status}`)}</p>
        )}
        {simplified && !showOriginal && <p>{t('reading.machineMade')}</p>}
      </div>

      {picked !== null && pickedToken?.level && (
        <WordCard
          key={picked}
          word={pickedToken.text}
          level={pickedToken.level}
          context={contextOf(tokens, picked)}
          onClose={() => setPicked(null)}
        />
      )}
    </div>
  );
}
