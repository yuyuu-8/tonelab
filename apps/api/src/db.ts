import pg from 'pg';

/** The part of a Postgres client the queries need, so tests can run them on an in-process Postgres. */
export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Database extends Queryable {
  /** Runs everything on one connection; rolls back when `run` throws. */
  transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T>;
}

export interface Db extends Database {
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

const queryable = (client: pg.Pool | pg.PoolClient): Queryable => ({
  async query<T>(sql: string, params?: unknown[]) {
    const { rows } = await client.query(sql, params);
    return { rows: rows as T[] };
  },
});

export function createDb(connectionString: string): Db {
  // Few connections: on Vercel every instance has its own pool.
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5000,
  });
  // An idle connection dropped by the server must not take the process down.
  pool.on('error', () => {});
  return {
    ...queryable(pool),
    async transaction(run) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query('begin');
        const result = await run(queryable(client));
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch(() => (broken = true));
        throw error;
      } finally {
        client.release(broken);
      }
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
