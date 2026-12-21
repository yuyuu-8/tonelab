import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db.js';

const config = loadConfig();
const db = config.databaseUrl ? createDb(config.databaseUrl) : null;
const app = buildApp({ db, logger: true });

if (!db) app.log.warn('DATABASE_URL is not set: /ready will report the database as down');

const shutdown = async () => {
  await app.close();
  await db?.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: config.port, host: config.host });
