import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createAccounts, DEVICE_DAYS, LINK_MINUTES } from './accounts.js';
import type { Database } from './db.js';
import type { Store } from './store.js';
import { exchange, MAX_ROWS, type SyncRequest } from './sync.js';

/** `__Host-`: the browser accepts it only over HTTPS and only for this exact host. */
const COOKIE = '__Host-tonelab';
const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

function tokenOf(req: FastifyRequest): string | null {
  const match = new RegExp(`(?:^|; )${COOKIE}=([\\w-]{20,100})(?:;|$)`).exec(
    req.headers.cookie ?? '',
  );
  return match?.[1] ?? null;
}

const HOUR = 3600;
const LIMITS = {
  create: { perClient: 10, total: 100 },
  connect: { perClient: 20, total: 1000 },
};

/**
 * Sync without accounts in the usual sense: a device holds a random token in a cookie, another one
 * joins with a one-time code. `store` must be the real database: limits that guard codes may not
 * silently fall back to the memory of one process.
 */
export function syncRoutes(app: FastifyInstance, db: Database, store: Store) {
  const accounts = createAccounts(db);

  void app.register(async (scope) => {
    scope.addHook('onRequest', async (req, reply) => {
      reply.header('cache-control', 'no-store');
      // Only our own page may call this. Browsers always send Origin with these methods.
      let origin: string | null = null;
      try {
        origin = new URL(req.headers.origin ?? '').host;
      } catch {
        // Missing or malformed: refused below.
      }
      if (origin === null || origin !== req.headers.host)
        return reply.code(403).send({ error: 'wrong_origin' });
    });
    scope.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
      const code = error.statusCode;
      if (code && code < 500) return reply.code(code).send({ error: 'bad_request' });
      req.log.error(error, 'sync failed');
      return reply.code(503).send({ error: 'unavailable' });
    });

    const allowed = async (kind: keyof typeof LIMITS, req: FastifyRequest) =>
      (await store.hit(`${kind}:${req.ip}`, HOUR)) <= LIMITS[kind].perClient &&
      (await store.hit(kind, 24 * HOUR)) <= LIMITS[kind].total;
    const limited = (reply: FastifyReply) => reply.code(429).send({ error: 'rate_limited' });
    const remember = (reply: FastifyReply, token: string) =>
      reply.header('set-cookie', cookie(token, DEVICE_DAYS * 24 * HOUR));

    /** Answers 401 itself and returns null for a device that is not connected. */
    const device = async (req: FastifyRequest, reply: FastifyReply) => {
      const token = tokenOf(req);
      const account = token && (await accounts.find(token));
      if (token && account) return { token, account };
      await reply.header('set-cookie', cookie('', 0)).code(401).send({ error: 'not_connected' });
      return null;
    };

    scope.post('/api/sync/create', async (req, reply) => {
      if (!(await allowed('create', req))) return limited(reply);
      const { token, recoveryCode } = await accounts.create();
      remember(reply, token);
      return { recoveryCode };
    });

    scope.post<{ Body: { code: string } }>(
      '/api/sync/connect',
      {
        schema: {
          body: {
            type: 'object',
            required: ['code'],
            properties: { code: { type: 'string', minLength: 1, maxLength: 100 } },
          },
        },
      },
      async (req, reply) => {
        if (!(await allowed('connect', req))) return limited(reply);
        const connected = await accounts.connect(req.body.code);
        if (!connected) return reply.code(404).send({ error: 'wrong_code' });
        remember(reply, connected.token);
        return { ok: true };
      },
    );

    scope.post('/api/sync/link', async (req, reply) => {
      const found = await device(req, reply);
      if (!found) return reply;
      return { code: await accounts.createLink(found.account), minutes: LINK_MINUTES };
    });

    scope.post('/api/sync/recovery', async (req, reply) => {
      const found = await device(req, reply);
      if (!found) return reply;
      return { recoveryCode: await accounts.renewRecovery(found.account) };
    });

    scope.post('/api/sync/disconnect', async (req, reply) => {
      const token = tokenOf(req);
      if (token) await accounts.disconnect(token);
      reply.header('set-cookie', cookie('', 0));
      return { ok: true };
    });

    scope.post('/api/sync/disconnect-others', async (req, reply) => {
      const found = await device(req, reply);
      if (!found) return reply;
      await accounts.disconnectOthers(found.account, found.token);
      return { ok: true };
    });

    scope.post('/api/sync/delete', async (req, reply) => {
      const found = await device(req, reply);
      if (!found) return reply;
      await accounts.remove(found.account);
      reply.header('set-cookie', cookie('', 0));
      return { ok: true };
    });

    scope.post<{ Body: SyncRequest }>(
      '/api/sync',
      {
        bodyLimit: 2 * 1024 * 1024,
        schema: {
          body: {
            type: 'object',
            required: ['since', 'entries', 'reviews'],
            properties: {
              since: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
              entries: { type: 'array', maxItems: MAX_ROWS },
              reviews: { type: 'array', maxItems: MAX_ROWS },
            },
          },
        },
      },
      async (req, reply) => {
        const found = await device(req, reply);
        if (!found) return reply;
        if ((await store.hit(`sync:${found.account}`, HOUR)) > 1000) return limited(reply);
        const result = await exchange(db, found.account, req.body);
        if (!result) return reply.code(401).send({ error: 'not_connected' });
        remember(reply, found.token); // Keeps an active device connected.
        return result;
      },
    );
  });
}
