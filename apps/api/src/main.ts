import { loadConfig } from './config.js';
import { loadLexicon } from './lexicon.js';
import { createServer } from './server.js';

const config = loadConfig();
const app = createServer(config, loadLexicon());

const shutdown = async () => {
  await app.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: config.port, host: config.host });
