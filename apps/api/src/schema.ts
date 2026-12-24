import type { Database } from './db.js';

const STATEMENTS = [
  `create table if not exists llm_cache (
    key text primary key,
    value jsonb not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists rate_limit (
    key text not null,
    window_start bigint not null,
    expires_at timestamptz not null,
    count integer not null,
    primary key (key, window_start)
  )`,
  // An account is only a random id: no email, no name. Codes and tokens are stored as hashes.
  `create table if not exists sync_account (
    id uuid primary key,
    recovery_hash text not null unique,
    rev bigint not null default 0,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists sync_device (
    token_hash text primary key,
    account_id uuid not null references sync_account on delete cascade,
    seen_at timestamptz not null default now()
  )`,
  `create index if not exists sync_device_account on sync_device (account_id)`,
  `create table if not exists sync_link (
    code_hash text primary key,
    account_id uuid not null references sync_account on delete cascade,
    expires_at timestamptz not null
  )`,
  `create table if not exists deck_entry (
    account_id uuid not null references sync_account on delete cascade,
    word text not null,
    glosses jsonb not null,
    context jsonb not null,
    added_at timestamptz not null,
    deleted_at timestamptz,
    rev bigint not null,
    primary key (account_id, word)
  )`,
  `create index if not exists deck_entry_rev on deck_entry (account_id, rev)`,
  `create table if not exists review (
    account_id uuid not null references sync_account on delete cascade,
    id uuid not null,
    word text not null,
    card_id text not null,
    rating smallint not null check (rating between 1 and 4),
    reviewed_at timestamptz not null,
    undone boolean not null,
    rev bigint not null,
    primary key (account_id, id)
  )`,
  `create index if not exists review_rev on review (account_id, rev)`,
];

const done = new WeakMap<Database, Promise<void>>();

/** Creates missing tables, once per process. */
export function migrate(db: Database): Promise<void> {
  let ready = done.get(db);
  if (!ready) {
    ready = db.transaction(async (tx) => {
      // Two instances starting together would both try to create the same table.
      await tx.query('select pg_advisory_xact_lock(740115)');
      for (const statement of STATEMENTS) await tx.query(statement);
    });
    done.set(db, ready);
    ready.catch(() => done.delete(db)); // The database may come up later.
  }
  return ready;
}
