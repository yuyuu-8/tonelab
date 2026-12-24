export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmProvider {
  name: string;
  complete(messages: ChatMessage[]): Promise<string>;
}

export interface ProviderOptions {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Extra body fields, such as the reasoning effort: providers spell them differently. */
  params?: Record<string, unknown>;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Any service that speaks the OpenAI chat completions protocol (DeepSeek, Groq). */
export function openAiCompatible(options: ProviderOptions): LlmProvider {
  const { name, baseUrl, apiKey, model, params, timeoutMs = 25_000 } = options;
  const request = options.fetch ?? fetch;
  return {
    name,
    async complete(messages) {
      const response = await request(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, temperature: 0.3, ...params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        throw new Error(`${name} answered ${response.status}: ${detail}`);
      }
      const body = (await response.json()) as {
        choices?: { message?: { content?: string | null } }[];
      };
      const content = body.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error(`${name} returned an empty answer`);
      return content;
    },
  };
}

/** Tries providers in order; an outage or an empty balance of the first one is not the user's problem. */
export function withFallback(
  providers: LlmProvider[],
  onError: (provider: string, error: unknown) => void = () => {},
): LlmProvider {
  return {
    name: providers.map((p) => p.name).join(' > '),
    async complete(messages) {
      for (const provider of providers) {
        try {
          return await provider.complete(messages);
        } catch (error) {
          onError(provider.name, error);
        }
      }
      throw new Error('No LLM provider answered');
    },
  };
}
