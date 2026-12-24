/** One reading of a word: pinyin with tone marks and its English meanings. */
export type Gloss = [pinyin: string, meanings: string[]];
export type GlossShard = Record<string, Gloss[]>;

export const GLOSS_SHARDS = 64;

/** Which file holds a word: the full dictionary is too big to load for one click. */
export function glossShard(word: string): number {
  return word.codePointAt(0)! % GLOSS_SHARDS;
}

/** `ru` covers fewer words; the reader falls back to `en`. */
export type GlossLanguage = 'en' | 'ru';
