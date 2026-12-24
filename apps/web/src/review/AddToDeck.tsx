import type { Gloss } from '@tonelab/reading';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { WordContext } from './context';
import { addWord, removeWord } from './deck';
import { useDeck } from './useDeck';

export function AddToDeck({
  word,
  glosses,
  context,
}: {
  word: string;
  glosses: Gloss[];
  context: WordContext;
}) {
  const { t } = useTranslation();
  const { status, entries } = useDeck();
  const [failed, setFailed] = useState(false);
  if (status === 'loading') return null;
  if (status === 'error' || failed) return <p className="warn">{t('review.storageError')}</p>;
  const entry = entries.get(word);
  // A word with progress is removed only from the review page, where the loss is visible.
  if (entry?.card) return <p className="muted">{t('review.inDeck')}</p>;
  const toggle = () =>
    (entry ? removeWord(word) : addWord(word, glosses, context)).catch(() => setFailed(true));
  return (
    <button className="listen" aria-pressed={Boolean(entry)} onClick={() => void toggle()}>
      {t(entry ? 'review.added' : 'review.add')}
    </button>
  );
}
