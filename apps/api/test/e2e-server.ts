import { buildApp } from '../src/app.js';
import { postgresStore } from '../src/store.js';
import { pglite } from './pglite.js';

const db = pglite();
const app = buildApp({ db: null, sync: { db, store: postgresStore(db) } });
await app.listen({ port: 3199, host: 'localhost' });
