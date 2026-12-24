import { deckChanged, onEdit, recompute, schedulerTools } from './deck';
import { openDeck, type DeckEntry } from './database';
import type { Answer } from './schedule';

/** The same shapes as in apps/api/src/sync.ts. */
type WireEntry = Pick<DeckEntry, 'word' | 'glosses' | 'context'> & {
  addedAt: string;
  deletedAt: string | null;
};
type WireAnswer = Omit<Answer, 'reviewedAt'> & { reviewedAt: string };
type Reply =
  | { reset: true }
  | {
      cursor: number;
      more: boolean;
      entries: WireEntry[];
      reviews: WireAnswer[];
      rejected: string[];
    };

export type SyncStatus =
  /** Not known yet, or this site has no sync server. */
  | 'unavailable'
  | 'off'
  | 'syncing'
  | 'done'
  /** No network or the server is down: will be tried again. */
  | 'waiting'
  /** The server no longer knows this device. */
  | 'signedOut'
  /** Everything else is synced, but some rows were refused. */
  | 'partial';
export interface SyncState {
  status: SyncStatus;
  syncedAt: Date | null;
}

let state: SyncState = { status: 'unavailable', syncedAt: null };
const listeners = new Set<() => void>();
const setState = (next: Partial<SyncState>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const syncSnapshot = () => state;
export function subscribeSync(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export class SyncError extends Error {
  constructor(readonly status: number) {
    super(`sync: ${status}`);
  }
}

async function call<T>(path: string, body: object = {}): Promise<T> {
  const response = await fetch(`/api/sync${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new SyncError(response.status);
  return (await response.json()) as T;
}

/** The server takes up to 200 rows of a kind; glosses make entries heavier. */
const BATCH = 100;

const toWire = (e: DeckEntry): WireEntry => ({
  word: e.word,
  glosses: e.glosses,
  context: e.context,
  addedAt: e.addedAt.toISOString(),
  deletedAt: e.deletedAt?.toISOString() ?? null,
});
const later = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b);

async function markAllDirty(cursorOnly: { syncedAt: Date | null }) {
  const tx = (await openDeck()).transaction(['entries', 'reviews', 'meta'], 'readwrite');
  for (const e of await tx.objectStore('entries').getAll())
    await tx.objectStore('entries').put({ ...e, dirty: 1 });
  for (const r of await tx.objectStore('reviews').getAll())
    await tx.objectStore('reviews').put({ ...r, dirty: 1 });
  await tx.objectStore('meta').put({ cursor: 0, syncedAt: cursorOnly.syncedAt }, 'sync');
  await tx.done;
}

/** Sends local changes and takes in remote ones until neither side has news. */
async function exchange(): Promise<'done' | 'partial' | 'off'> {
  const tools = await schedulerTools();
  /** Each row goes once per run, so a refused one cannot cause an endless loop. */
  const sent = new Set<string>();
  const refused = new Set<string>();
  let resets = 0;
  for (;;) {
    const db = await openDeck();
    const meta = await db.get('meta', 'sync');
    if (!meta) return 'off';
    const fresh = <T>(rows: T[], key: (row: T) => string) =>
      rows.filter((r) => !sent.has(key(r))).slice(0, BATCH);
    const entries = fresh(await db.getAllFromIndex('entries', 'dirty', 1), (e) => `w${e.word}`);
    const reviews = fresh(await db.getAllFromIndex('reviews', 'dirty', 1), (r) => `r${r.id}`);

    const reply = await call<Reply>('', {
      since: meta.cursor,
      entries: entries.map(toWire),
      reviews: reviews.map(({ dirty: _, ...r }) => ({
        ...r,
        reviewedAt: r.reviewedAt.toISOString(),
      })),
    });
    if ('reset' in reply) {
      if (resets++) throw new Error('sync: the server keeps asking for a reset');
      await markAllDirty(meta);
      continue;
    }
    entries.forEach((e) => sent.add(`w${e.word}`));
    reviews.forEach((r) => sent.add(`r${r.id}`));
    reply.rejected.forEach((key) => refused.add(key));

    const tx = db.transaction(['entries', 'reviews', 'meta'], 'readwrite');
    const entryStore = tx.objectStore('entries');
    const reviewStore = tx.objectStore('reviews');
    // Disconnected while the request was on its way: leave everything as it is.
    if (!(await tx.objectStore('meta').get('sync'))) return 'off';

    // Rows edited during the request stay dirty and go next time.
    for (const e of entries) {
      const now = await entryStore.get(e.word);
      const same = +now!.addedAt === +e.addedAt && +(now!.deletedAt ?? 0) === +(e.deletedAt ?? 0);
      if (same && !refused.has(e.word)) await entryStore.put({ ...now!, dirty: 0 });
    }
    for (const r of reviews) {
      const now = await reviewStore.get(r.id);
      if (now!.undone === r.undone && !refused.has(r.id))
        await reviewStore.put({ ...now!, dirty: 0 });
    }

    const touched = new Set<string>();
    for (const wire of reply.entries) {
      const mine = await entryStore.get(wire.word);
      const addedAt = new Date(wire.addedAt);
      const deletedAt = wire.deletedAt ? new Date(wire.deletedAt) : null;
      if (mine && +mine.addedAt >= +addedAt && +(mine.deletedAt ?? 0) >= +(deletedAt ?? 0))
        continue;
      const newer = !mine || addedAt > mine.addedAt ? wire : mine;
      await entryStore.put({
        introducedAt: null,
        card: null,
        updatedAt: new Date(),
        dirty: 0,
        ...mine,
        word: wire.word,
        glosses: newer.glosses,
        glossLanguage: newer === mine ? mine.glossLanguage : undefined,
        context: newer.context,
        addedAt: later(mine?.addedAt ?? null, addedAt)!,
        deletedAt: later(mine?.deletedAt ?? null, deletedAt),
      });
      touched.add(wire.word);
    }
    for (const wire of reply.reviews) {
      const mine = await reviewStore.get(wire.id);
      if (mine && (mine.undone || !wire.undone)) continue;
      await reviewStore.put({ ...wire, reviewedAt: new Date(wire.reviewedAt), dirty: 0 });
      touched.add(wire.word);
    }
    for (const word of touched) await recompute(tx, word, tools);
    await tx
      .objectStore('meta')
      .put({ cursor: reply.cursor, syncedAt: reply.more ? meta.syncedAt : new Date() }, 'sync');
    await tx.done;
    if (touched.size) await deckChanged();

    const full = entries.length === BATCH || reviews.length === BATCH;
    if (!reply.more && !full) return refused.size ? 'partial' : 'done';
  }
}

let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let failures = 0;

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  clearTimeout(timer);
  running = (async () => {
    try {
      if (!(await (await openDeck()).get('meta', 'sync'))) return setState({ status: 'off' });
      setState({ status: 'syncing' });
      // One tab at a time.
      const status = navigator.locks
        ? await navigator.locks.request('tonelab.sync', exchange)
        : await exchange();
      failures = 0;
      const meta = await (await openDeck()).get('meta', 'sync');
      setState({ status, syncedAt: meta?.syncedAt ?? null });
    } catch (error) {
      if (error instanceof SyncError && error.status === 401)
        return setState({ status: 'signedOut' });
      setState({ status: 'waiting' });
      timer = setTimeout(() => void syncNow(), Math.min(15 * 60_000, 15_000 * 2 ** failures++));
    } finally {
      running = null;
      if (again) {
        again = false;
        schedule(1000);
      }
    }
  })();
  return running;
}
function schedule(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

let started = false;
/** Called once by the app. Sites without a sync server stay quiet. */
export async function startSync() {
  if (started) return;
  started = true;
  let connected: boolean;
  try {
    const db = await openDeck();
    const meta = await db.get('meta', 'sync');
    connected = Boolean(meta);
    if (meta) setState({ status: 'waiting', syncedAt: meta.syncedAt });
  } catch {
    return; // No storage, no deck: the review page explains it.
  }
  if (!connected) {
    try {
      const features = (await (await fetch('/api/features')).json()) as { sync?: boolean };
      if (!features.sync) return;
    } catch {
      return;
    }
    if (state.status === 'unavailable') setState({ status: 'off' });
  }
  const ifConnected = (run: () => void) => () => {
    if (state.status !== 'off' && state.status !== 'signedOut') run();
  };
  onEdit(ifConnected(() => schedule(3000)));
  window.addEventListener(
    'online',
    ifConnected(() => void syncNow()),
  );
  document.addEventListener(
    'visibilitychange',
    // Also on leaving: the next device may be opened right away.
    ifConnected(() => void syncNow()),
  );
  if (connected) void syncNow();
}

/** Everything on this device is offered to the server and merged there. */
async function join() {
  await markAllDirty({ syncedAt: null });
  await syncNow();
}

export async function turnOn(): Promise<string> {
  const { recoveryCode } = await call<{ recoveryCode: string }>('/create');
  await join();
  return recoveryCode;
}
export async function connect(code: string) {
  await call('/connect', { code });
  await join();
}
export const createLink = () => call<{ code: string; minutes: number }>('/link');
export const renewRecovery = () => call<{ recoveryCode: string }>('/recovery');
export const disconnectOthers = () => call('/disconnect-others');

async function forget() {
  await (await openDeck()).delete('meta', 'sync');
  setState({ status: 'off', syncedAt: null });
}
/** Cards stay on this device in both cases. */
export async function disconnect() {
  await call('/disconnect');
  await forget();
}
export async function deleteServerData() {
  await call('/delete');
  await forget();
}
