import pg from 'pg';

/** The part of a Postgres client the queries need, so tests can run them on an in-process Postgres. */
export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Db extends Queryable {
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

export function createDb(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 2000 });
  // An idle connection dropped by the server must not take the process down.
  pool.on('error', () => {});
  return {
    async query<T>(sql: string, params?: unknown[]) {
      const { rows } = await pool.query(sql, params);
      return { rows: rows as T[] };
    },
    async ping() {
      try {
        await pool.query('select 1');
        return true;
      } catch {
        return false;
      }
    },
    close: () => pool.end(),
  };
}
