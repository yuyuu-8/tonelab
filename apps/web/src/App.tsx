import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Route, Routes } from 'react-router';
import { LANGUAGES } from './i18n';
import { ReadingPage } from './reading/ReadingPage';
import { startSync } from './review/sync';
import { useQueue } from './review/useDeck';
import { TonesPage } from './tones/TonesPage';
import { WordsPage } from './words/WordsPage';

/** Loaded on demand: the scheduler is needed only here. */
const ReviewPage = lazy(() => import('./review/ReviewPage'));
/** Microphone self-check that saves takes to disk; exists only on the dev server. */
const CheckPage = import.meta.env.DEV ? lazy(() => import('./check/CheckPage')) : null;

export function App() {
  const { t, i18n } = useTranslation();
  const { queue } = useQueue();
  useEffect(() => void startSync(), []);
  return (
    <>
      <a className="skip" href="#main">
        {t('app.skip')}
      </a>
      <header className="topbar">
        <span className="brand">{t('app.name')}</span>
        <nav>
          <NavLink to="/" end>
            {t('nav.tones')}
          </NavLink>
          <NavLink to="/words">{t('nav.words')}</NavLink>
          <NavLink to="/reading">{t('nav.reading')}</NavLink>
          <NavLink to="/review">
            {t('nav.review')}
            {queue.length > 0 && (
              <span className="badge" aria-label={t('review.left', { count: queue.length })}>
                {queue.length}
              </span>
            )}
          </NavLink>
        </nav>
        <select
          aria-label={t('nav.language')}
          value={i18n.resolvedLanguage}
          onChange={(e) => void i18n.changeLanguage(e.target.value)}
        >
          {LANGUAGES.map((lng) => (
            <option key={lng} value={lng}>
              {lng.toUpperCase()}
            </option>
          ))}
        </select>
      </header>
      <main id="main">
        <Routes>
          <Route path="/" element={<TonesPage />} />
          <Route path="/words" element={<WordsPage />} />
          <Route path="/reading" element={<ReadingPage />} />
          <Route
            path="/review"
            element={
              <Suspense>
                <ReviewPage />
              </Suspense>
            }
          />
          {CheckPage && (
            <Route
              path="/check"
              element={
                <Suspense>
                  <CheckPage />
                </Suspense>
              }
            />
          )}
        </Routes>
      </main>
      <footer className="muted">
        {t('app.audioCredit')} <a href="https://github.com/hugolpz/audio-cmn">Audio-CMN</a> (Chen
        Wang, Yue Tan, Nicolas Vion, Hugo Pierre Lopez),{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.{' '}
        {t('app.dictionaryCredit')} <a href="https://cc-cedict.org/wiki/">CC-CEDICT</a>,{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>;{' '}
        <a href="https://bkrs.info">大БКРС</a>
      </footer>
    </>
  );
}
