import type { Lexicon } from './lexicon';

const HAN_RUN = /(\p{Script=Han}+)/u;

export function isHan(text: string): boolean {
  return /^\p{Script=Han}/u.test(text);
}

/** Splits text into dictionary words; everything that is not Chinese is passed through. */
export function segment(text: string, lexicon: Lexicon): string[] {
  return text
    .split(HAN_RUN)
    .flatMap((run) => (isHan(run) ? splitRun(run, lexicon) : run ? [run] : []));
}

/**
 * The most probable split, with words treated as independent (Viterbi over a unigram model).
 * `exclude` forbids one word, which gives the best split of that word into parts.
 */
export function splitRun(run: string, lexicon: Lexicon, exclude?: string): string[] {
  const chars = [...run];
  const logTotal = Math.log(lexicon.totalFreq);
  const best = new Array<number>(chars.length + 1).fill(-Infinity);
  const from = new Array<number>(chars.length + 1).fill(0);
  best[0] = 0;
  for (let start = 0; start < chars.length; start++) {
    let word = '';
    for (let end = start + 1; end <= chars.length && end - start <= lexicon.maxLength; end++) {
      word += chars[end - 1];
      const entry = word === exclude ? undefined : lexicon.entries.get(word);
      // A character missing from the dictionary stands alone, at a price below any known word.
      if (!entry && end - start > 1) continue;
      const score = best[start]! + (entry ? Math.log(Math.max(entry.freq, 1)) : -3) - logTotal;
      if (score > best[end]!) {
        best[end] = score;
        from[end] = start;
      }
    }
  }
  const words: string[] = [];
  for (let end = chars.length; end > 0; end = from[end]!)
    words.unshift(chars.slice(from[end]!, end).join(''));
  return words;
}
