import type { Coverage, HskLevel } from '@tonelab/reading';

/** The server rejects longer texts. */
export const MAX_SIMPLIFY = 1500;

export interface Simplified {
  text: string;
  before: Coverage;
  after: Coverage;
}

export type SimplifyError = 'rate_limited' | 'not_chinese' | 'failed';

/** False also when there is no API at all: a static host answers with the page itself. */
export async function canSimplify(): Promise<boolean> {
  try {
    const response = await fetch('/api/features');
    return response.ok && ((await response.json()) as { simplify?: boolean }).simplify === true;
  } catch {
    return false;
  }
}

export async function requestSimplified(
  text: string,
  level: HskLevel,
  signal: AbortSignal,
): Promise<Simplified | SimplifyError> {
  try {
    const response = await fetch('/api/simplify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, level }),
      signal,
    });
    if (response.ok) return (await response.json()) as Simplified;
    if (response.status === 429) return 'rate_limited';
    return response.status === 422 ? 'not_chinese' : 'failed';
  } catch {
    return 'failed';
  }
}
