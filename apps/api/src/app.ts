import Fastify from 'fastify';
import type { Db } from './db.js';

export interface AppDeps {
  db: Db | null;
  logger?: boolean;
}

export function buildApp({ db, logger = false }: AppDeps) {
  const app = Fastify({ logger });

  /** Liveness: the process is up. Never touches dependencies. */
  app.get('/health', async () => ({ status: 'ok' }));

  /** Readiness: dependencies are reachable. Load balancers route traffic only when this is 200. */
  app.get('/ready', async (_req, reply) => {
    const dbUp = db ? await db.ping() : false;
    return reply
      .code(dbUp ? 200 : 503)
      .send({ status: dbUp ? 'ok' : 'unavailable', db: dbUp ? 'up' : 'down' });
  });

  return app;
}
