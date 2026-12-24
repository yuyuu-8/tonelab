import { createHash } from 'node:crypto';
import { isHan, type HskLevel, type Lexicon } from '@tonelab/reading';
import Fastify from 'fastify';
import type { Database, Db } from './db.js';
import type { LlmProvider } from './llm.js';
import { SIMPLIFY_VERSION, simplify, type Simplified } from './simplify.js';
import type { Store } from './store.js';
import { syncRoutes } from './sync-routes.js';

export const MAX_TEXT = 1500;
/** Only requests that reach the LLM count; cached answers are free. */
const HOURLY_PER_CLIENT = 20;

export interface AppDeps {
  db: Pick<Db, 'ping'> | null;
  llm?: LlmProvider | null;
  store?: Store;
  lexicon?: Lexicon;
  /** Protects the provider's quota and the budget. */
  dailyRewrites?: number;
  /** Turns on sync between devices. The store must be the database itself, not a fallback. */
  sync?: { db: Database; store: Store };
  logger?: boolean;
  /** Take the client address from X-Forwarded-For; only behind a proxy that sets it itself. */
  trustProxy?: boolean;
}

interface SimplifyBody {
  text: string;
  level: HskLevel;
}

const simplifySchema = {
  body: {
    type: 'object',
    required: ['text', 'level'],
    additionalProperties: false,
    properties: {
      text: { type: 'string', minLength: 1, maxLength: MAX_TEXT },
      level: { type: 'integer', minimum: 1, maximum: 6 },
    },
  },
};

export function buildApp(deps: AppDeps) {
  const { db, llm, store, lexicon, dailyRewrites = 45, logger = false, trustProxy = false } = deps;
  const app = Fastify({ logger, trustProxy, bodyLimit: 32 * 1024 });

  /** Liveness: the process is up. Never touches dependencies. */
  app.get('/health', async () => ({ status: 'ok' }));

  /** Readiness: dependencies are reachable. Load balancers route traffic only when this is 200. */
  app.get('/ready', async (_req, reply) => {
    const dbUp = db ? await db.ping() : false;
    return reply
      .code(dbUp ? 200 : 503)
      .send({ status: dbUp ? 'ok' : 'unavailable', db: dbUp ? 'up' : 'down' });
  });

  /** What this deployment can do, so the page does not offer a button that cannot work. */
  app.get('/api/features', async () => ({
    simplify: Boolean(llm && store && lexicon),
    sync: Boolean(deps.sync),
  }));

  app.post<{ Body: SimplifyBody }>(
    '/api/simplify',
    { schema: simplifySchema },
    async (req, reply) => {
      if (!llm || !store || !lexicon) return reply.code(503).send({ error: 'unavailable' });
      const text = req.body.text.trim();
      const { level } = req.body;
      const visible = [...text].filter((c) => /[\p{L}\p{N}]/u.test(c));
      if (visible.filter(isHan).length < visible.length / 2 || !visible.length)
        return reply.code(422).send({ error: 'not_chinese' });

      const key = createHash('sha256')
        .update(JSON.stringify([SIMPLIFY_VERSION, level, text]))
        .digest('hex');
      const cached = (await store.getCached(key)) as Simplified | undefined;
      if (cached) return { ...cached, cached: true };

      const overLimit =
        (await store.hit(`client:${req.ip}`, 3600)) > HOURLY_PER_CLIENT ||
        (await store.hit('all', 86_400)) > dailyRewrites;
      if (overLimit) return reply.code(429).send({ error: 'rate_limited' });

      let result: Simplified;
      try {
        result = await simplify(text, level, llm, lexicon);
      } catch (error) {
        req.log.error(error, 'simplify failed');
        return reply.code(502).send({ error: 'llm_failed' });
      }
      await store.setCached(key, result);
      return { ...result, cached: false };
    },
  );

  if (deps.sync) syncRoutes(app, deps.sync.db, deps.sync.store);

  return app;
}
