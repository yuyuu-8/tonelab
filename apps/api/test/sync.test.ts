import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createDb, type Database, type Db } from '../src/db.js';
import { migrate } from '../src/schema.js';
import { postgresStore } from '../src/store.js';
import type { SyncResponse, WireEntry, WireReview } from '../src/sync.js';
import { pglite } from './pglite.js';

type Page = Exclude<SyncResponse, { reset: true }>;

const T = (day: number) => new Date(Date.UTC(2026, 10, day)).toISOString();
const entry = (word: string, over: Partial<WireEntry> = {}): WireEntry => ({
  word,
  glosses: [['cí', ['word']]],
  context: { before: '一个', after: '。' },
  addedAt: T(1),
  deletedAt: null,
  ...over,
});
const review = (word: string, over: Partial<WireReview> = {}): WireReview => ({
  id: randomUUID(),
  word,
  cardId: 'card-1',
  rating: 3,
  reviewedAt: T(2),
  undone: false,
  ...over,
});

/** The real server when TEST_DATABASE_URL is set (CI), otherwise the in-process one. */
const url = process.env.TEST_DATABASE_URL;
let db: Database;
let real: Db | null = null;
let app: ReturnType<typeof buildApp>;
beforeAll(async () => {
  db = real = url ? createDb(url) : null!;
  db ??= pglite();
  await migrate(db);
  await db.query('truncate sync_account, rate_limit cascade');
  app = buildApp({ db: null, sync: { db, store: postgresStore(db) } });
});
afterAll(() => real?.close());

let client = 0;
/** One browser: keeps its cookie and has its own address. */
function browser() {
  let cookie = '';
  const ip = `10.0.${client >> 8}.${client++ & 255}`;
  const call = async (path: string, payload: object = {}, headers: object = {}) => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/sync${path}`,
      remoteAddress: ip,
      headers: { host: 'tonelab.test', origin: 'https://tonelab.test', cookie, ...headers },
      payload,
    });
    const set = res.headers['set-cookie'];
    if (typeof set === 'string') cookie = set.split(';')[0]!;
    return res;
  };
  return {
    call,
    cookie: () => cookie,
    sync: async (since: number, entries: unknown[] = [], reviews: unknown[] = []) =>
      (await call('', { since, entries, reviews })).json() as Page,
  };
}
async function twoDevices() {
  const a = browser();
  const { recoveryCode } = (await a.call('/create')).json() as { recoveryCode: string };
  const b = browser();
  const { code } = (await a.call('/link')).json() as { code: string };
  expect((await b.call('/connect', { code })).statusCode).toBe(200);
  return { a, b, recoveryCode, code };
}

describe('connecting devices', () => {
  it('uses a link code once and accepts it as a person would type it', async () => {
    const a = browser();
    await a.call('/create');
    const { code } = (await a.call('/link')).json() as { code: string };
    const typed = `${code.slice(0, 4)}-${code.slice(4)} `.toLowerCase().replace(/0/g, 'o');
    expect((await browser().call('/connect', { code: typed })).statusCode).toBe(200);
    expect((await browser().call('/connect', { code })).statusCode).toBe(404);
  });

  it('refuses an expired link code', async () => {
    const a = browser();
    await a.call('/create');
    const { code } = (await a.call('/link')).json() as { code: string };
    await db.query("update sync_link set expires_at = now() - interval '1 second'");
    expect((await browser().call('/connect', { code })).statusCode).toBe(404);
  });

  it('lets a new device in with the recovery code until it is replaced', async () => {
    const { a, recoveryCode } = await twoDevices();
    expect((await browser().call('/connect', { code: recoveryCode })).statusCode).toBe(200);
    await a.call('/recovery');
    expect((await browser().call('/connect', { code: recoveryCode })).statusCode).toBe(404);
  });

  it('keeps no secret in readable form', async () => {
    const { a, recoveryCode } = await twoDevices();
    const { rows } = await db.query('select * from sync_account, sync_device');
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain(recoveryCode);
    expect(stored).not.toContain(a.cookie().split('=')[1]);
  });

  it('forgets a device, all other devices, or everything', async () => {
    const { a, b } = await twoDevices();
    await a.sync(0, [entry('词')]);
    await a.call('/disconnect-others');
    expect((await b.call('/link')).statusCode).toBe(401);
    expect((await a.call('/link')).statusCode).toBe(200);
    const token = a.cookie();
    await a.call('/disconnect');
    expect((await a.call('/link', {}, { cookie: token })).statusCode).toBe(401);

    const c = browser();
    await c.call('/create');
    await c.sync(0, [entry('删除')], [review('删除')]);
    await c.call('/delete');
    const { rows } = await db.query("select 1 from deck_entry where word = '删除'");
    expect(rows).toEqual([]);
  });

  it('accepts calls only from its own page', async () => {
    const a = browser();
    expect((await a.call('/create', {}, { origin: 'https://evil.test' })).statusCode).toBe(403);
    expect((await a.call('/create', {}, { origin: '' })).statusCode).toBe(403);
    await a.call('/create');
    expect(a.cookie()).toMatch(/^__Host-tonelab=/);
  });

  it('limits guessing', async () => {
    const guesser = browser();
    let last = 0;
    for (let i = 0; i < 21; i++)
      last = (await guesser.call('/connect', { code: 'AAAAAAAA' })).statusCode;
    expect(last).toBe(429);
  });
});

describe('sync', () => {
  it('carries words and answers to the other device', async () => {
    const { a, b } = await twoDevices();
    const answer = review('词');
    await a.sync(0, [entry('词')], [answer]);
    const pulled = await b.sync(0);
    expect(pulled.entries).toEqual([entry('词')]);
    expect(pulled.reviews).toEqual([answer]);
    expect((await b.sync(pulled.cursor)).entries).toEqual([]);
  });

  it('keeps both answers given offline and ignores a repeated request', async () => {
    const { a, b } = await twoDevices();
    const one = review('词', { rating: 1 });
    const two = review('词', { rating: 4, reviewedAt: T(3) });
    await a.sync(0, [entry('词')], [one]);
    await b.sync(0, [entry('词')], [two]);
    const { cursor, reviews } = await a.sync(0);
    expect(reviews.map((r) => r.id).sort()).toEqual([one.id, two.id].sort());
    expect((await b.sync(cursor, [entry('词')], [two])).reviews).toEqual([]);
  });

  it('takes an answer back for good', async () => {
    const { a, b } = await twoDevices();
    const answer = review('词');
    const { cursor } = await a.sync(0, [entry('词')], [answer]);
    await b.sync(0, [], [{ ...answer, undone: true }]);
    expect((await a.sync(cursor)).reviews).toEqual([{ ...answer, undone: true }]);
    await a.sync(0, [], [answer]); // A late copy does not restore it.
    expect((await a.sync(0)).reviews[0]!.undone).toBe(true);
  });

  it('merges deletion and adding again in any order', async () => {
    const deleted = entry('词', { deletedAt: T(3) });
    const again = entry('词', { addedAt: T(5), context: { before: '新', after: '' } });
    for (const order of [
      [deleted, again],
      [again, deleted],
    ]) {
      const { a } = await twoDevices();
      for (const e of order) await a.sync(0, [e]);
      expect((await a.sync(0)).entries).toEqual([{ ...again, deletedAt: T(3) }]);
    }
  });

  it('refuses bad rows and stores the good ones', async () => {
    const { a } = await twoDevices();
    const future = new Date(Date.now() + 48 * 3600_000).toISOString();
    const bad = [
      entry('未来', { addedAt: future }),
      entry('大', { glosses: [['x', ['y'.repeat(1999), ...Array(9).fill('z'.repeat(1999))]]] }),
      { word: '空' },
      null,
    ];
    const good = review('词');
    const result = await a.sync(
      0,
      [...bad, entry('词')],
      [review('词', { rating: 9 }), { ...good, id: 'x' }, good],
    );
    expect(result.rejected).toHaveLength(6);
    expect(result.entries.map((e) => e.word)).toEqual(['词']);
    expect(result.reviews.map((r) => r.id)).toEqual([good.id]);
  });

  it('pages without losing rows', async () => {
    const { a, b } = await twoDevices();
    for (let batch = 0; batch < 7; batch++)
      await a.sync(
        0,
        [],
        Array.from({ length: 150 }, () => review('词')),
      );
    const seen = new Set<string>();
    let since = 0;
    let pages = 0;
    for (;;) {
      const page = await b.sync(since);
      page.reviews.forEach((r) => seen.add(r.id));
      since = page.cursor;
      pages++;
      if (!page.more) break;
    }
    expect(seen.size).toBe(1050);
    expect(pages).toBeGreaterThan(1);
  });

  it('asks for everything again when the server is behind the device', async () => {
    const { a } = await twoDevices();
    expect(await a.sync(99)).toEqual({ reset: true });
  });

  it('never shows one account to another', async () => {
    const { a } = await twoDevices();
    const { a: stranger } = await twoDevices();
    const answer = review('秘密');
    await a.sync(0, [entry('秘密')], [answer]);
    await stranger.sync(0, [entry('秘密', { addedAt: T(9) })], [{ ...answer, undone: true }]);
    const mine = await a.sync(0);
    expect(mine.entries).toEqual([entry('秘密')]);
    expect(mine.reviews).toEqual([answer]);
    expect((await browser().call('', { since: 0, entries: [], reviews: [] })).statusCode).toBe(401);
  });

  // The in-process database has one connection, so only a real server can interleave these.
  it.runIf(url)('misses nothing while two devices push at once', async () => {
    const { a, b } = await twoDevices();
    const reader = browser();
    const { code } = (await a.call('/link')).json() as { code: string };
    await reader.call('/connect', { code });
    const seen = new Set<string>();
    let since = 0;
    let pushing = true;
    const read = async () => {
      const page = await reader.sync(since);
      page.reviews.forEach((r) => seen.add(r.id));
      since = page.cursor;
      return page.more;
    };
    const pushes = Promise.all(
      [a, b, a, b].map(async (device) => {
        for (let i = 0; i < 15; i++)
          await device.sync(
            0,
            [],
            Array.from({ length: 20 }, () => review('词')),
          );
      }),
    ).finally(() => (pushing = false));
    while (pushing) await read();
    await pushes;
    while (await read());
    expect(seen.size).toBe(4 * 15 * 20);
  });
});
