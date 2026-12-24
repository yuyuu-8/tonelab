/** HSK 2.0 levels: 1200 words up to level 4, 5000 up to level 6. */
export type HskLevel = 1 | 2 | 3 | 4 | 5 | 6;
export const HSK_LEVELS: readonly HskLevel[] = [1, 2, 3, 4, 5, 6];

export interface LexiconEntry {
  /** Occurrences in the frequency source; 0 when it does not list the word. */
  freq: number;
  level: HskLevel | null;
  /** For words outside the HSK 2.0 list: where the HSK 3.0 list would place them. */
  approxLevel: HskLevel | null;
  /** The dictionary has a proper name spelled this way (北京, 李). */
  name: boolean;
}

export interface Lexicon {
  entries: ReadonlyMap<string, LexiconEntry>;
  totalFreq: number;
  maxLength: number;
}

/** One word per line: `word freq [level | ~level] [n]`. Written by scripts/build-dictionary.ts. */
export function parseLexicon(text: string): Lexicon {
  const entries = new Map<string, LexiconEntry>();
  let totalFreq = 0;
  let maxLength = 1;
  for (const line of text.split('\n')) {
    const [word, freq, ...flags] = line.split(' ');
    if (!word || freq === undefined) continue;
    const level = flags.find((f) => f !== 'n');
    const value = level ? (Number(level.replace('~', '')) as HskLevel) : null;
    const approx = level?.startsWith('~') ?? false;
    const entry: LexiconEntry = {
      freq: Number(freq),
      level: approx ? null : value,
      approxLevel: approx ? value : null,
      name: flags.includes('n'),
    };
    entries.set(word, entry);
    totalFreq += entry.freq;
    maxLength = Math.max(maxLength, [...word].length);
  }
  return { entries, totalFreq, maxLength };
}
