import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const fakeDb = (up: boolean) => ({ ping: async () => up, close: async () => {} });

describe('health endpoints', () => {
  it('/health is always ok', async () => {
    const res = await buildApp({ db: null }).inject('/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('/ready is 200 when the database answers', async () => {
    const res = await buildApp({ db: fakeDb(true) }).inject('/ready');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', db: 'up' });
  });

  it('/ready is 503 when the database is down or not configured', async () => {
    for (const db of [fakeDb(false), null]) {
      const res = await buildApp({ db }).inject('/ready');
      expect(res.statusCode).toBe(503);
      expect(res.json().db).toBe('down');
    }
  });
});

describe('config', () => {
  it('has dev defaults', () => {
    expect(loadConfig({})).toMatchObject({ port: 3000, databaseUrl: undefined });
  });

  it('prefers the free provider', () => {
    const { providers } = loadConfig({ DEEPSEEK_API_KEY: 'a', GROQ_API_KEY: 'b' });
    expect(providers.map((p) => p.name)).toEqual(['groq', 'deepseek']);
  });
});
