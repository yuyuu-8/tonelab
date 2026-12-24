import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { encode } from 'uqr';
import {
  connect,
  createLink,
  deleteServerData,
  disconnect,
  disconnectOthers,
  renewRecovery,
  subscribeSync,
  SyncError,
  syncNow,
  syncSnapshot,
  turnOn,
} from './sync';

const HASH = /^#connect=([0-9A-Za-z]+)$/;
const groups = (code: string) => code.match(/.{1,4}/g)!.join('-');

/** Read once and removed from the address bar, so that the code does not stay in the history. */
function takeCodeFromAddress(): string | null {
  const code = HASH.exec(window.location.hash)?.[1] ?? null;
  if (code) window.history.replaceState(window.history.state, '', window.location.pathname);
  return code;
}
// Outside React: effects and initialisers may run twice.
const scanned = takeCodeFromAddress();
let scannedUsed = false;

type View =
  | { name: 'main' }
  | { name: 'connect'; code: string }
  | { name: 'recovery'; code: string }
  | { name: 'link'; code: string; minutes: number }
  | { name: 'confirmDelete' };

export function SyncPanel() {
  const { t, i18n } = useTranslation();
  const { status, syncedAt } = useSyncExternalStore(subscribeSync, syncSnapshot);
  const [view, setView] = useState<View>(() =>
    scanned && !scannedUsed ? { name: 'connect', code: scanned } : { name: 'main' },
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (view.name === 'connect' && view.code) heading.current?.scrollIntoView({ block: 'center' });
  }, [view]);

  if (status === 'unavailable') return <p className="muted">{t('review.local')}</p>;

  const main = () => setView({ name: 'main' });
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      const code = error instanceof SyncError ? error.status : 0;
      setMessage(
        t(
          code === 404
            ? 'sync.error.code'
            : code === 429
              ? 'sync.error.limit'
              : code === 401
                ? 'sync.error.signedOut'
                : 'sync.error.failed',
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  const button = (label: string, action: () => Promise<void>, className = 'listen') => (
    <button className={className} disabled={busy} onClick={() => void run(action)}>
      {label}
    </button>
  );
  const connected = status !== 'off' && status !== 'signedOut';

  return (
    <section className="sync" aria-labelledby="sync-title">
      <h2 id="sync-title" ref={heading}>
        {t('sync.title')}
      </h2>

      {view.name === 'main' && !connected && (
        <>
          <p>{t(status === 'signedOut' ? 'sync.signedOut' : 'sync.off')}</p>
          <div className="controls">
            {status === 'off' &&
              button(
                t('sync.turnOn'),
                async () => setView({ name: 'recovery', code: await turnOn() }),
                'record',
              )}
            {button(t('sync.enterCode'), async () => setView({ name: 'connect', code: '' }))}
          </div>
        </>
      )}

      {view.name === 'main' && connected && (
        <>
          <p role="status" data-testid="sync-status">
            {t(`sync.status.${status}`)}{' '}
            {syncedAt && (
              <span className="muted">
                {t('sync.last', {
                  time: syncedAt.toLocaleString(i18n.resolvedLanguage, {
                    day: 'numeric',
                    month: 'long',
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                })}
              </span>
            )}
          </p>
          <div className="controls">
            {button(
              t('sync.addDevice'),
              async () => setView({ name: 'link', ...(await createLink()) }),
              'record',
            )}
            {button(t('sync.now'), () => syncNow())}
          </div>
          <details>
            <summary>{t('sync.more')}</summary>
            <div className="controls">
              {button(t('sync.newRecovery'), async () =>
                setView({ name: 'recovery', code: (await renewRecovery()).recoveryCode }),
              )}
              {button(t('sync.disconnectOthers'), async () => {
                await disconnectOthers();
                setMessage(t('sync.othersDisconnected'));
              })}
              {button(t('sync.disconnect'), disconnect)}
              {button(t('sync.delete'), async () => setView({ name: 'confirmDelete' }))}
            </div>
          </details>
        </>
      )}

      {view.name === 'recovery' && (
        <>
          <p>{t('sync.recovery')}</p>
          <p className="code" data-testid="recovery-code">
            {groups(view.code)}
          </p>
          <div className="controls">
            {button(t('sync.copy'), async () => {
              await navigator.clipboard.writeText(groups(view.code));
              setMessage(t('sync.copied'));
            })}
            <a
              className="listen"
              download="tonelab-recovery-code.txt"
              href={`data:text/plain;charset=utf-8,${encodeURIComponent(
                `Tonelab ${window.location.origin}/review\n${t('sync.recoveryFile')}\n${groups(view.code)}\n`,
              )}`}
            >
              {t('sync.download')}
            </a>
            {button(
              t('sync.saved'),
              async () => {
                main();
              },
              'record',
            )}
          </div>
        </>
      )}

      {view.name === 'link' && (
        <>
          <p>{t('sync.scan')}</p>
          <Qr text={`${window.location.origin}/review#connect=${view.code}`} />
          <p>{t('sync.orType', { minutes: view.minutes })}</p>
          <p className="code" data-testid="link-code">
            {groups(view.code)}
          </p>
          <p className="muted">{t('sync.iosApp')}</p>
          {button(t('sync.back'), async () => main())}
        </>
      )}

      {view.name === 'connect' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = view.code;
            void run(async () => {
              await connect(code);
              scannedUsed = true;
              main();
            });
          }}
        >
          <p>{t('sync.connectHint')}</p>
          <input
            className="code"
            aria-label={t('sync.code')}
            placeholder={t('sync.code')}
            value={view.code}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            onChange={(e) => setView({ name: 'connect', code: e.target.value })}
          />
          <div className="controls">
            <button className="record" disabled={busy || !view.code.trim()}>
              {t('sync.connect')}
            </button>
            {button(t('sync.back'), async () => {
              scannedUsed = true;
              main();
            })}
          </div>
        </form>
      )}

      {view.name === 'confirmDelete' && (
        <>
          <p>{t('sync.deleteHint')}</p>
          <div className="controls">
            {button(
              t('sync.deleteYes'),
              async () => {
                await deleteServerData();
                main();
              },
              'record',
            )}
            {button(t('sync.back'), async () => main())}
          </div>
        </>
      )}

      <p aria-live="polite">{message}</p>
    </section>
  );
}

function Qr({ text }: { text: string }) {
  const { t } = useTranslation();
  const { data, size } = encode(text, { border: 3 });
  const path = data
    .flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('sync.qr')}>
      {/* Always dark on light: many cameras do not read inverted codes. */}
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" shapeRendering="crispEdges" />
    </svg>
  );
}
