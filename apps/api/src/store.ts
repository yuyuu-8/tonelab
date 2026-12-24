import type { Queryable } from './db.js';

/** Finished rewrites and request counters. */
export interface Store {
  getCached(key: string): Promise<unknown>;
  setCached(key: string, value: unknown): Promise<void>;
  /** Counts one more use of `key` in the current window and returns the total. */
  hit(key: string, windowSeconds: number): Promise<number>;
}

const windowStart = (seconds: number) => Math.floor(Date.now() / 1000 / seconds) * seconds;

export function memoryStore(maxCached = 500): Store {
  const cache = new Map<string, unknown>();
  const counters = new Map<string, { until: number; count: number }>();
  return {
    async getCached(key) {
      return cache.get(key);
    },
    async setCached(key, value) {
      if (cache.size >= maxCached) cache.delete(cache.keys().next().value!);
      cache.set(key, value);
    },
    async hit(key, seconds) {
      const now = Date.now() / 1000;
      for (const [k, c] of counters) if (c.until <= now) counters.delete(k);
      const counter = counters.get(key) ?? { until: windowStart(seconds) + seconds, count: 0 };
      counters.set(key, counter);
      return ++counter.count;
    },
  };
}

const SCHEMA = [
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
];

export function postgresStore(db: Queryable): Store {
  let ready: Promise<void> | null = null;
  const migrate = () => {
    ready ??= (async () => {
      for (const statement of SCHEMA) await db.query(statement);
    })().catch((error: unknown) => {
      ready = null; // The database may come up later.
      throw error;
    });
    return ready;
  };
  return {
    async getCached(key) {
      await migrate();
      const { rows } = await db.query<{ value: unknown }>(
        'select value from llm_cache where key = $1',
        [key],
      );
      return rows[0]?.value;
    },
    async setCached(key, value) {
      await migrate();
      await db.query(
        'insert into llm_cache (key, value) values ($1, $2) on conflict (key) do nothing',
        [key, JSON.stringify(value)],
      );
    },
    async hit(key, seconds) {
      await migrate();
      await db.query('delete from rate_limit where expires_at < now()');
      const start = windowStart(seconds);
      const { rows } = await db.query<{ count: number }>(
        `insert into rate_limit (key, window_start, expires_at, count)
         values ($1, $2, to_timestamp($3), 1)
         on conflict (key, window_start) do update set count = rate_limit.count + 1
         returning count`,
        [key, start, start + seconds],
      );
      return rows[0]!.count;
    },
  };
}

/** Uses the memory store while the database is unreachable: limits still hold within the process. */
export function resilientStore(
  main: Store,
  backup: Store,
  onError: (error: unknown) => void = () => {},
): Store {
  const attempt = async <T>(run: (store: Store) => Promise<T>): Promise<T> => {
    try {
      return await run(main);
    } catch (error) {
      onError(error);
      return run(backup);
    }
  };
  return {
    getCached: (key) => attempt((s) => s.getCached(key)),
    setCached: (key, value) => attempt((s) => s.setCached(key, value)),
    hit: (key, seconds) => attempt((s) => s.hit(key, seconds)),
  };
}
