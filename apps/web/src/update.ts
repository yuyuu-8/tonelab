/**
 * Opens a new release at once. The service worker first shows the version it has stored, and that
 * one asks for files the site may no longer have. Texts and cards are saved, so a reload is safe,
 * but it must not cut off someone who is already recording.
 */
export function followReleases() {
  const worker = navigator.serviceWorker;
  if (!worker?.controller) return; // First visit: the page is fresh already.
  let touched = false;
  let outdated = false;
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(type, () => (touched = true), { capture: true, once: true });

  worker.addEventListener('controllerchange', () => {
    outdated = true;
    if (!touched) window.location.reload();
  });
  // Someone was busy: change the version together with the page.
  window.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element).closest?.<HTMLAnchorElement>('nav a[href]');
      if (!outdated || !link || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      window.location.assign(link.href);
    },
    { capture: true },
  );
}
