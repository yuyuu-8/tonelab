import type { Database } from './db.js';

/** Rows as they travel between a device and the server; times are ISO strings. */
export interface WireEntry {
  word: string;
  glosses: [string, string[]][];
  context: { before: string; after: string };
  addedAt: string;
  deletedAt: string | null;
}
export interface WireReview {
  id: string;
  word: string;
  cardId: string;
  rating: number;
  reviewedAt: string;
  undone: boolean;
}
export interface SyncRequest {
  since: number;
  entries: unknown[];
  reviews: unknown[];
}
export type SyncResponse =
  /** The server is behind the device (restored from a backup): send everything again. */
  | { reset: true }
  | {
      cursor: number;
      more: boolean;
      entries: WireEntry[];
      reviews: WireReview[];
      /** Words and review ids the server refused to store. */
      rejected: string[];
    };

export const MAX_ROWS = 200;
const PAGE = 500;
const MAX_ENTRIES = 5000;
const MAX_REVIEWS = 100_000;
const MAX_ENTRY_CHARS = 16_000;
const MAX_AHEAD_MS = 24 * 3600_000;
const EPOCH = Date.UTC(2020, 0, 1);

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isText = (x: unknown, max: number): x is string =>
  // Postgres cannot store a zero character.
  typeof x === 'string' && x.length <= max && !x.includes('\0');
/** A clock far in the future would make its answers win over everything that comes later. */
const isTime = (x: unknown): x is string => {
  if (typeof x !== 'string' || !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(x)) return false;
  const time = Date.parse(x);
  return time > EPOCH && time < Date.now() + MAX_AHEAD_MS;
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function readEntry(x: unknown): WireEntry | null {
  if (!isObject(x) || !isText(x.word, 40) || !x.word) return null;
  const { word, glosses, context, addedAt, deletedAt } = x;
  if (!isTime(addedAt) || !(deletedAt === null || isTime(deletedAt))) return null;
  if (!isObject(context) || !isText(context.before, 500) || !isText(context.after, 500))
    return null;
  const glossesOk =
    Array.isArray(glosses) &&
    glosses.every(
      (g) =>
        Array.isArray(g) &&
        g.length === 2 &&
        isText(g[0], 200) &&
        Array.isArray(g[1]) &&
        g[1].every((m) => isText(m, 2000)),
    );
  if (!glossesOk || JSON.stringify(glosses).length > MAX_ENTRY_CHARS) return null;
  return {
    word,
    glosses: glosses as WireEntry['glosses'],
    context: { before: context.before, after: context.after },
    addedAt,
    deletedAt,
  };
}

function readReview(x: unknown): WireReview | null {
  if (!isObject(x) || !isText(x.word, 40) || !x.word) return null;
  const { id, word, cardId, rating, reviewedAt, undone } = x;
  if (typeof id !== 'string' || !UUID.test(id) || !isText(cardId, 64)) return null;
  if (![1, 2, 3, 4].includes(rating as number) || typeof undone !== 'boolean') return null;
  if (!isTime(reviewedAt)) return null;
  return { id: id.toLowerCase(), word, cardId, rating: rating as number, reviewedAt, undone };
}

/** Bad rows are named, not fatal: one of them must not block the rest of the deck. */
function readRows<T>(rows: unknown[], read: (x: unknown) => T | null, key: 'word' | 'id') {
  const good = new Map<string, T>();
  const rejected: string[] = [];
  for (const row of rows) {
    const name = isObject(row) && typeof row[key] === 'string' ? row[key].slice(0, 64) : '';
    const value = read(row);
    if (value) good.set(name.toLowerCase(), value);
    else rejected.push(name);
  }
  return { good: [...good.values()], rejected };
}

export async function exchange(
  db: Database,
  account: string,
  request: SyncRequest,
): Promise<SyncResponse | null> {
  const entries = readRows(request.entries, readEntry, 'word');
  const reviews = readRows(request.reviews, readReview, 'id');
  const rejected = [...entries.rejected, ...reviews.rejected];

  const known = await db.query<{ rev: string }>('select rev from sync_account where id = $1', [
    account,
  ]);
  if (!known.rows[0]) return null;
  if (request.since > Number(known.rows[0].rev)) return { reset: true };

  if (entries.good.length || reviews.good.length)
    await db.transaction(async (tx) => {
      // The row lock makes pushes of one account take turns, so revisions appear in order and
      // a device that has read up to N will never miss a row numbered below N.
      const { rows } = await tx.query<{ rev: string }>(
        'update sync_account set rev = rev + 1 where id = $1 returning rev',
        [account],
      );
      const rev = rows[0]!.rev;
      const { rows: counts } = await tx.query<{ entries: number; reviews: number }>(
        `select (select count(*)::int from deck_entry where account_id = $1) as entries,
                (select count(*)::int from review where account_id = $1) as reviews`,
        [account],
      );
      if (counts[0]!.entries + entries.good.length > MAX_ENTRIES)
        rejected.push(...entries.good.splice(0).map((e) => e.word));
      if (counts[0]!.reviews + reviews.good.length > MAX_REVIEWS)
        rejected.push(...reviews.good.splice(0).map((r) => r.id));

      // The later addition and the later deletion win; the word is alive if it was added last.
      await tx.query(
        `insert into deck_entry as old
           (account_id, word, glosses, context, added_at, deleted_at, rev)
         select $1, word, glosses, context, "addedAt", "deletedAt", $2
         from jsonb_to_recordset($3::jsonb) as x(
           word text, glosses jsonb, context jsonb, "addedAt" timestamptz, "deletedAt" timestamptz)
         on conflict (account_id, word) do update set
           glosses = case when excluded.added_at > old.added_at
                          then excluded.glosses else old.glosses end,
           context = case when excluded.added_at > old.added_at
                          then excluded.context else old.context end,
           added_at = greatest(old.added_at, excluded.added_at),
           deleted_at = greatest(old.deleted_at, excluded.deleted_at),
           rev = excluded.rev
         where excluded.added_at > old.added_at
            or excluded.deleted_at > coalesce(old.deleted_at, '-infinity')`,
        [account, rev, JSON.stringify(entries.good)],
      );
      // An answer never changes, it can only be taken back.
      await tx.query(
        `insert into review as old
           (account_id, id, word, card_id, rating, reviewed_at, undone, rev)
         select $1, id, word, "cardId", rating, "reviewedAt", undone, $2
         from jsonb_to_recordset($3::jsonb) as x(
           id uuid, word text, "cardId" text, rating smallint, "reviewedAt" timestamptz,
           undone boolean)
         on conflict (account_id, id) do update set undone = true, rev = excluded.rev
         where excluded.undone and not old.undone`,
        [account, rev, JSON.stringify(reviews.good)],
      );
    });

  // A page ends only at a whole revision, otherwise its remaining rows would be skipped.
  const { rows: revs } = await db.query<{ rev: string; count: number }>(
    `select rev, count(*)::int as count from (
       select rev from deck_entry where account_id = $1 and rev > $2
       union all
       select rev from review where account_id = $1 and rev > $2
     ) changed group by rev order by rev limit $3`,
    [account, request.since, PAGE],
  );
  let cursor = request.since;
  let size = 0;
  let taken = 0;
  for (const { rev, count } of revs) {
    if (size && size + count > PAGE) break;
    size += count;
    cursor = Number(rev);
    taken++;
  }
  const range = [account, request.since, cursor];
  const pulledEntries = await db.query<{
    word: string;
    glosses: WireEntry['glosses'];
    context: WireEntry['context'];
    added_at: Date;
    deleted_at: Date | null;
  }>(
    `select word, glosses, context, added_at, deleted_at from deck_entry
     where account_id = $1 and rev > $2 and rev <= $3`,
    range,
  );
  const pulledReviews = await db.query<{
    id: string;
    word: string;
    card_id: string;
    rating: number;
    reviewed_at: Date;
    undone: boolean;
  }>(
    `select id, word, card_id, rating, reviewed_at, undone from review
     where account_id = $1 and rev > $2 and rev <= $3`,
    range,
  );
  return {
    cursor,
    more: taken < revs.length || revs.length === PAGE,
    entries: pulledEntries.rows.map((r) => ({
      word: r.word,
      glosses: r.glosses,
      context: r.context,
      addedAt: r.added_at.toISOString(),
      deletedAt: r.deleted_at?.toISOString() ?? null,
    })),
    reviews: pulledReviews.rows.map((r) => ({
      id: r.id,
      word: r.word,
      cardId: r.card_id,
      rating: r.rating,
      reviewedAt: r.reviewed_at.toISOString(),
      undone: r.undone,
    })),
    rejected,
  };
}
