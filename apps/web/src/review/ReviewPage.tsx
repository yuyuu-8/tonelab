import type { GlossLanguage } from '@tonelab/reading';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Glosses } from '../reading/Glosses';
import { answerTime, removeWord, saveAnswer, translateDeck, type DeckEntry } from './deck';
import { formatInterval } from './interval';
import { NEW_PER_DAY } from './queue';
import { loadScheduler, outcomes, type Outcome, type Scheduler } from './schedule';
import { SyncPanel } from './SyncPanel';
import { useQueue } from './useDeck';

const GRADES = ['again', 'hard', 'good', 'easy'] as const;

export default function ReviewPage() {
  const { t, i18n } = useTranslation();
  const { deck, queue } = useQueue();
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [undo, setUndo] = useState<(() => Promise<void>) | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => void loadScheduler().then(setScheduler), []);

  const language = i18n.resolvedLanguage as GlossLanguage;
  const stale = [...deck.entries.values()].some((e) => e.glossLanguage !== language);
  useEffect(() => {
    if (stale) translateDeck(language).catch(() => {}); // Offline: next time.
  }, [stale, language]);

  /** One write at a time: a double press must not answer the next card. */
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (deck.status === 'error' || failed)
    return (
      <p className="warn" role="alert">
        {t('review.storageError')}
      </p>
    );
  if (deck.status === 'loading' || !scheduler) return null;

  const entries = [...deck.entries.values()].sort((a, b) => +b.addedAt - +a.addedAt);
  const waiting = entries.filter((e) => !e.card).length;
  const next = entries
    .filter((e) => e.card)
    .reduce<Date | null>((min, e) => (!min || e.card!.dueAt < min ? e.card!.dueAt : min), null);
  const current = queue[0];

  return (
    <section>
      <h1>{t('review.title')}</h1>
      {current ? (
        <>
          <p className="muted" data-testid="left">
            {t('review.left', { count: queue.length })}
          </p>
          <Card
            // A repeated card starts closed again.
            key={`${current.word} ${+current.updatedAt}`}
            entry={current}
            scheduler={scheduler}
            onAnswer={(outcome) =>
              void run(async () => {
                const takeBack = await saveAnswer(current, outcome);
                setUndo(() => takeBack);
              })
            }
          />
        </>
      ) : (
        <div className="placeholder" data-testid="done">
          <p>{t(entries.length ? 'review.done' : 'review.empty')}</p>
          {entries.length > 0 && (
            <p className="muted">
              {waiting > 0
                ? t('review.waiting', { count: waiting, max: NEW_PER_DAY })
                : next &&
                  t('review.next', {
                    date: next.toLocaleDateString(i18n.resolvedLanguage, {
                      day: 'numeric',
                      month: 'long',
                    }),
                  })}
            </p>
          )}
          <p>
            <Link to="/reading">{t('review.toReading')}</Link>
          </p>
        </div>
      )}
      {undo && (
        <button
          className="listen"
          onClick={() =>
            void run(async () => {
              await undo();
              setUndo(null);
            })
          }
        >
          {t('review.undo')}
        </button>
      )}

      {entries.length > 0 && (
        <details className="deck">
          <summary>{t('review.all', { count: entries.length })}</summary>
          <ul>
            {entries.map((e) => (
              <li key={e.word}>
                <span className="hanzi" lang="zh-Hans">
                  {e.word}
                </span>
                <span className="muted">
                  {e.glosses[0]?.[0]} · {e.glosses[0]?.[1][0]}
                </span>
                <button
                  className="listen"
                  aria-label={t('review.removeWord', { word: e.word })}
                  onClick={() =>
                    void run(async () => {
                      await removeWord(e.word);
                      setUndo(null); // It could bring the removed word back.
                    })
                  }
                >
                  {t('review.remove')}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <SyncPanel />
    </section>
  );
}

function Card({
  entry,
  scheduler,
  onAnswer,
}: {
  entry: DeckEntry;
  scheduler: Scheduler;
  onAnswer: (outcome: Outcome) => void;
}) {
  const { t, i18n } = useTranslation();
  const [openedAt, setOpenedAt] = useState<Date | null>(null);
  const options = useMemo(
    () => (openedAt ? outcomes(scheduler, entry.card, openedAt) : null),
    [scheduler, entry, openedAt],
  );

  useEffect(() => {
    if (!options || !openedAt) return;
    const onKey = (e: KeyboardEvent) => {
      const outcome = options[Number(e.key) - 1];
      if (outcome && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) onAnswer(outcome);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, openedAt, onAnswer]);

  return (
    <div className="review-card" data-testid="card">
      <p className="review-word hanzi" lang="zh-Hans">
        {entry.word}
      </p>
      <p className="review-context" lang="zh-Hans">
        {entry.context.before}
        <mark>{entry.word}</mark>
        {entry.context.after}
      </p>
      {options && openedAt ? (
        <>
          <Glosses word={entry.word} glosses={entry.glosses} />
          <div className="grades" role="group" aria-label={t('review.howWell')}>
            {options.map((outcome, i) => (
              <button
                key={GRADES[i]}
                className={GRADES[i] === 'good' ? 'grade main' : 'grade'}
                // Space or Enter opens the card and then accepts the usual answer.
                autoFocus={GRADES[i] === 'good'}
                onClick={() => onAnswer(outcome)}
              >
                {t(`review.grade.${GRADES[i]}`)}
                <small>
                  {formatInterval(+outcome.card.dueAt - +openedAt, i18n.resolvedLanguage!)}
                </small>
              </button>
            ))}
          </div>
          <p className="muted keys">{t('review.keys')}</p>
        </>
      ) : (
        <button className="record" autoFocus onClick={() => setOpenedAt(answerTime(entry))}>
          {t('review.show')}
        </button>
      )}
    </div>
  );
}
