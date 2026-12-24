import type { Gloss, WordLevel } from '@tonelab/reading';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AddToDeck } from '../review/AddToDeck';
import type { WordContext } from '../review/context';
import { lookUp } from './dictionary';
import { Glosses } from './Glosses';

export function WordCard({
  word,
  level,
  context,
  onClose,
}: {
  word: string;
  level: WordLevel;
  context: WordContext;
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
      {Array.isArray(glosses) && (
        <>
          <Glosses glosses={glosses} />
          {glosses.length > 0 && <AddToDeck word={word} glosses={glosses} context={context} />}
        </>
      )}
    </aside>
  );
}
