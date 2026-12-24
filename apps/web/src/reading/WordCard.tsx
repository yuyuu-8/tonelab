import type { Gloss, WordLevel } from '@tonelab/reading';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lookUp } from './dictionary';

export function WordCard({
  word,
  level,
  onClose,
}: {
  word: string;
  level: WordLevel;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [glosses, setGlosses] = useState<Gloss[] | 'error' | null>(null);

  useEffect(() => {
    let current = true;
    lookUp(word).then(
      (found) => current && setGlosses(found),
      () => current && setGlosses('error'),
    );
    return () => {
      current = false;
    };
  }, [word]);

  return (
    <aside className="word-card" aria-live="polite" aria-label={t('reading.card')}>
      <button className="close" onClick={onClose} aria-label={t('reading.close')}>
        ×
      </button>
      <p className="word-card-head">
        <span className="hanzi" lang="zh-Hans">
          {word}
        </span>{' '}
        <span className="muted">
          {'level' in level
            ? t(`reading.level.${level.kind}`, { level: level.level })
            : t(`reading.level.${level.kind}`)}
        </span>
      </p>
      {glosses === 'error' && <p className="warn">{t('reading.dictionaryError')}</p>}
      {Array.isArray(glosses) && !glosses.length && <p>{t('reading.noGloss')}</p>}
      {Array.isArray(glosses) && (
        <dl>
          {glosses.map(([pinyin, meanings]) => (
            <div key={pinyin}>
              <dt>{pinyin}</dt>
              <dd lang="en">{meanings.join('; ')}</dd>
            </div>
          ))}
        </dl>
      )}
    </aside>
  );
}
