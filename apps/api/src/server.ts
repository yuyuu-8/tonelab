import type { Lexicon } from '@tonelab/reading';
import { buildApp } from './app.js';
import type { Config } from './config.js';
import { createDb } from './db.js';
import { openAiCompatible, withFallback } from './llm.js';
import { memoryStore, postgresStore, resilientStore } from './store.js';

/** Wires the app from the configuration; used by the local server and by the Vercel function. */
export function createServer(config: Config, lexicon: Lexicon, { trustProxy = false } = {}) {
  const db = config.databaseUrl ? createDb(config.databaseUrl) : null;
  const memory = memoryStore();
  const app = buildApp({
    db,
    llm: config.providers.length
      ? withFallback(config.providers.map(openAiCompatible), (provider, error) =>
          app.log.warn({ provider, err: error }, 'LLM provider failed'),
        )
      : null,
    store: db
      ? resilientStore(postgresStore(db), memory, (error) =>
          app.log.warn({ err: error }, 'database unavailable, using memory'),
        )
      : memory,
    lexicon,
    dailyRewrites: config.dailyRewrites,
    logger: true,
    trustProxy,
  });
  app.addHook('onClose', async () => db?.close());

  if (!db) app.log.warn('DATABASE_URL is not set: cache and limits live in memory');
  if (!config.providers.length) app.log.warn('No LLM key is set: simplification is off');
  return app;
}
