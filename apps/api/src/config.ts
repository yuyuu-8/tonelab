import type { ProviderOptions } from './llm.js';

export interface Config {
  port: number;
  host: string;
  databaseUrl: string | undefined;
  providers: ProviderOptions[];
  /** Rewrites per day for all visitors together. */
  dailyRewrites: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const providers: ProviderOptions[] = [];
  // Groq first: its free tier is enough. DeepSeek is paid and only steps in if it has a balance.
  if (env.GROQ_API_KEY)
    providers.push({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: env.GROQ_API_KEY,
      model: env.GROQ_MODEL ?? 'openai/gpt-oss-120b',
      params: { max_completion_tokens: 6000, reasoning_effort: 'low' },
    });
  if (env.DEEPSEEK_API_KEY)
    providers.push({
      name: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      apiKey: env.DEEPSEEK_API_KEY,
      model: env.DEEPSEEK_MODEL ?? 'deepseek-flash',
      params: { max_tokens: 6000 },
    });
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL,
    providers,
    // Groq's free tier allows 100 requests a day, and one rewrite takes up to two.
    dailyRewrites: Number(env.DAILY_REWRITES ?? 45),
  };
}
