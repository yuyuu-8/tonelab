import type { HskLevel, Lexicon } from './lexicon';
import { isHan, segment, splitRun } from './segment';

export type WordLevel =
  /** In the HSK list. */
  | { kind: 'listed'; level: HskLevel }
  /**
   * Not in the list, but a learner of this level should cope: the word is made of known words
   * (这个 = 这 + 个) or stands at a similar place in the HSK 3.0 list (饭: HSK 2.0 has only 米饭).
   */
  | { kind: 'estimated'; level: HskLevel }
  | { kind: 'name' }
  /** In the dictionary or not, but beyond HSK 6. */
  | { kind: 'unlisted' };

export interface Token {
  text: string;
  /** null for punctuation, spaces, digits and Latin text. */
  level: WordLevel | null;
}

export function levelOf(word: string, lexicon: Lexicon): WordLevel {
  const entry = lexicon.entries.get(word);
  if (entry?.level) return { kind: 'listed', level: entry.level };
  const estimates = entry?.approxLevel ? [entry.approxLevel] : [];
  const parts = splitRun(word, lexicon, word);
  const levels = parts.map((part) => {
    const known = lexicon.entries.get(part);
    return known?.level ?? known?.approxLevel ?? null;
  });
  if (parts.length > 1 && levels.every((l) => l !== null) && !entry?.name)
    estimates.push(Math.max(...levels) as HskLevel);
  if (estimates.length) return { kind: 'estimated', level: Math.min(...estimates) as HskLevel };
  return { kind: entry?.name ? 'name' : 'unlisted' };
}

export function analyze(text: string, lexicon: Lexicon): Token[] {
  const seen = new Map<string, WordLevel>();
  return segment(text, lexicon).map((word) => {
    if (!isHan(word)) return { text: word, level: null };
    let level = seen.get(word);
    if (!level) seen.set(word, (level = levelOf(word, lexicon)));
    return { text: word, level };
  });
}

/** Names are never above the level: a reader meets them as names, not as vocabulary. */
export function isAbove(level: WordLevel, target: HskLevel): boolean {
  if (level.kind === 'name') return false;
  return level.kind === 'unlisted' || level.level > target;
}

export interface Coverage {
  words: number;
  /** Share of running words within the level, 0–1; 1 for a text without Chinese words. */
  share: number;
  /** Distinct words above the level, in order of appearance. */
  above: string[];
}

export function coverage(tokens: Token[], target: HskLevel): Coverage {
  const words = tokens.filter((t) => t.level !== null);
  const above = words.filter((t) => isAbove(t.level!, target)).map((t) => t.text);
  return {
    words: words.length,
    share: words.length ? 1 - above.length / words.length : 1,
    above: [...new Set(above)],
  };
}
