import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseLexicon } from '@tonelab/reading';
// Bundled as text, so the function does not depend on files next to it.
import lexiconText from '@tonelab/reading/lexicon.txt';
import { loadConfig } from './config.js';
import { createServer } from './server.js';

// Vercel overwrites X-Forwarded-For with the real client address, so it can be trusted there.
const app = createServer(loadConfig(), parseLexicon(lexiconText), { trustProxy: true });
const ready = app.ready();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ready;
  app.server.emit('request', req, res);
}
