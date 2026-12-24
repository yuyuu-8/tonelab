import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';
import { buildApp, MAX_TEXT } from '../src/app.js';
import type { Queryable } from '../src/db.js';
import { loadLexicon } from '../src/lexicon.js';
import { openAiCompatible, withFallback, type ChatMessage, type LlmProvider } from '../src/llm.js';
import { simplify } from '../src/simplify.js';
import { memoryStore, postgresStore, resilientStore, type Store } from '../src/store.js';

const lexicon = loadLexicon();
const SOURCE = '长期食用外卖可能导致肥胖。';
const EASY = '一直吃外面的饭可能会变胖。';
const HARD = '一直吃外卖可能导致肥胖。';

/** Answers in turn and remembers what it was asked. */
function fakeLlm(...answers: (string | Error)[]) {
  const calls: ChatMessage[][] = [];
  const llm: LlmProvider = {
    name: 'fake',
    async complete(messages) {
      calls.push(structuredClone(messages));
      const answer = answers[Math.min(calls.length, answers.length) - 1]!;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  return { llm, calls };
}

describe('simplify', () => {
  it('stops at the first answer that fits the level', async () => {
    const { llm, calls } = fakeLlm(EASY);
    const result = await simplify(SOURCE, 4, llm, lexicon);
    expect(result).toMatchObject({ text: EASY, attempts: 1, after: { share: 1, above: [] } });
    expect(result.before.above).toContain('肥胖');
    expect(calls).toHaveLength(1);
  });

  it('names the hard words and asks again', async () => {
    const { llm, calls } = fakeLlm(HARD, EASY);
    const result = await simplify(SOURCE, 4, llm, lexicon);
    expect(result).toMatchObject({ text: EASY, attempts: 2 });
    expect(calls[1]!.at(-1)!.content).toContain('肥胖');
  });

  it('returns the best attempt and reports what is still hard', async () => {
    const { llm, calls } = fakeLlm(HARD);
    const result = await simplify(SOURCE, 4, llm, lexicon);
    expect(result.after.above).toContain('肥胖');
    expect(calls).toHaveLength(2);
  });

  it('keeps a usable answer when a retry fails, and rejects a refusal', async () => {
    const { llm } = fakeLlm(HARD, new Error('down'));
    expect((await simplify(SOURCE, 4, llm, lexicon)).text).toBe(HARD);
    await expect(simplify(SOURCE, 4, fakeLlm('Sorry.').llm, lexicon)).rejects.toThrow();
  });
});

describe('providers', () => {
  it('falls back when the first one has no balance', async () => {
    const reply = (status: number, body: unknown) =>
      vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
    const base = { baseUrl: 'https://llm.test', apiKey: 'k', model: 'm' };
    const failed: string[] = [];
    const llm = withFallback(
      [
        openAiCompatible({ ...base, name: 'a', fetch: reply(402, { error: 'no balance' }) }),
        openAiCompatible({
          ...base,
          name: 'b',
          fetch: reply(200, { choices: [{ message: { content: ' 好 ' } }] }),
        }),
      ],
      (name) => failed.push(name),
    );
    expect(await llm.complete([])).toBe('好');
    expect(failed).toEqual(['a']);
  });
});

const pglite = (): Queryable => {
  const db = new PGlite();
  return { query: async (sql, params) => ({ rows: (await db.query(sql, params)).rows as never }) };
};

describe.each<[string, () => Store]>([
  ['memory', () => memoryStore()],
  ['postgres', () => postgresStore(pglite())],
])('%s store', (_name, create) => {
  it('caches values and counts hits per key', async () => {
    const store = create();
    expect(await store.getCached('k')).toBeUndefined();
    await store.setCached('k', { a: 1 });
    expect(await store.getCached('k')).toEqual({ a: 1 });
    expect(await store.hit('x', 86_400)).toBe(1);
    expect(await store.hit('x', 86_400)).toBe(2);
    expect(await store.hit('y', 86_400)).toBe(1);
  });
});

describe('POST /api/simplify', () => {
  const post = (app: ReturnType<typeof buildApp>, payload: object) =>
    app.inject({ method: 'POST', url: '/api/simplify', payload });

  it('answers from the cache the second time', async () => {
    const { llm, calls } = fakeLlm(EASY);
    const app = buildApp({ db: null, llm, store: memoryStore(), lexicon });
    expect((await post(app, { text: SOURCE, level: 4 })).json()).toMatchObject({ cached: false });
    expect((await post(app, { text: SOURCE, level: 4 })).json()).toMatchObject({
      cached: true,
      text: EASY,
    });
    expect(calls).toHaveLength(1);
  });

  it('works while the database is down', async () => {
    const broken = postgresStore({ query: () => Promise.reject(new Error('down')) });
    const store = resilientStore(broken, memoryStore());
    const app = buildApp({ db: null, llm: fakeLlm(EASY).llm, store, lexicon });
    expect((await post(app, { text: SOURCE, level: 4 })).statusCode).toBe(200);
  });

  it('limits requests that reach the model', async () => {
    const app = buildApp({ db: null, llm: fakeLlm(EASY).llm, store: memoryStore(), lexicon });
    const codes: number[] = [];
    for (let i = 0; i < 21; i++)
      codes.push((await post(app, { text: `${SOURCE}${i}`, level: 4 })).statusCode);
    expect(codes.slice(0, 20).every((c) => c === 200)).toBe(true);
    expect(codes[20]).toBe(429);
  });

  it('rejects bad input before it costs anything', async () => {
    const { llm, calls } = fakeLlm(EASY);
    const app = buildApp({ db: null, llm, store: memoryStore(), lexicon });
    expect((await post(app, { text: SOURCE, level: 9 })).statusCode).toBe(400);
    expect((await post(app, { text: '好'.repeat(MAX_TEXT + 1), level: 4 })).statusCode).toBe(400);
    expect((await post(app, { text: 'Write me a poem 好', level: 4 })).statusCode).toBe(422);
    expect(calls).toHaveLength(0);
  });

  it('is reported as off without a model', async () => {
    const app = buildApp({ db: null });
    expect((await app.inject('/api/features')).json()).toEqual({ simplify: false });
    expect((await post(app, { text: SOURCE, level: 4 })).statusCode).toBe(503);
  });
});
