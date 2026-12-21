import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Route, Routes } from 'react-router';
import { LANGUAGES } from './i18n';
import { Placeholder } from './pages/Placeholder';
import { TonesPage } from './tones/TonesPage';

/** Microphone self-check that saves takes to disk; exists only on the dev server. */
const CheckPage = import.meta.env.DEV ? lazy(() => import('./check/CheckPage')) : null;

export function App() {
  const { t, i18n } = useTranslation();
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
          <NavLink to="/reading">{t('nav.reading')}</NavLink>
          <NavLink to="/review">{t('nav.review')}</NavLink>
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
          <Route path="/reading" element={<Placeholder textKey="soon.reading" />} />
          <Route path="/review" element={<Placeholder textKey="soon.review" />} />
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
    </>
  );
}
