import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db.js';
import { loadLexicon } from './lexicon.js';
import { openAiCompatible, withFallback } from './llm.js';
import { memoryStore, postgresStore, resilientStore } from './store.js';

const config = loadConfig();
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
  lexicon: loadLexicon(),
  dailyRewrites: config.dailyRewrites,
  logger: true,
});

if (!db) app.log.warn('DATABASE_URL is not set: cache and limits live in memory');
if (!config.providers.length) app.log.warn('No LLM key is set: simplification is off');

const shutdown = async () => {
  await app.close();
  await db?.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: config.port, host: config.host });
