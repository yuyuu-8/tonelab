import { PGlite } from '@electric-sql/pglite';
import type { Database, Queryable } from '../src/db.js';

/** A real Postgres inside the process, one connection. */
export function pglite(): Database {
  const db = new PGlite();
  const wrap = (client: Pick<PGlite, 'query'>): Queryable => ({
    query: async (sql, params) => ({ rows: (await client.query(sql, params)).rows as never }),
  });
  return { ...wrap(db), transaction: (run) => db.transaction((tx) => run(wrap(tx))) as never };
}
