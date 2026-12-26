import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import './i18n';
import './styles.css';
import { followReleases } from './update';

followReleases();

// After a release an open tab may ask for a part of the old version that is gone: load the new one.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('tonelab.reloadedAt') ?? 0);
  if (Date.now() - last < 60_000 || !navigator.onLine) return; // Not a matter of versions.
  event.preventDefault();
  sessionStorage.setItem('tonelab.reloadedAt', String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
