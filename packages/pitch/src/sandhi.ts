import type { Tone } from './score.js';

/** Tone of a syllable inside a word; 5 is the neutral tone. */
export type WordTone = Tone | 5;

export interface Syllable {
  hanzi: string;
  /** Dictionary tone. */
  tone: WordTone;
}

export interface WordOptions {
  /** Set for ordinals, dates and digit strings (第一, 一月), where 一 keeps its first tone. */
  keepYi?: boolean;
}

/**
 * Turns the dictionary tones of one word into the tones actually spoken:
 * - 不 is tone 2 before tone 4, otherwise tone 4; neutral between repeated verbs (好不好);
 * - 一 is tone 2 before tone 4, tone 4 before tones 1-3, tone 1 at the end; neutral in 看一看;
 * - a third tone before another third tone becomes a second tone.
 *
 * Runs of three or more third tones depend on how the phrase is grouped (老板好 against 小老板).
 * This applies the rule left to right, which gives 2+2+3: right for 老板好, one of the two
 * accepted readings elsewhere.
 */
export function spokenTones(word: readonly Syllable[], options: WordOptions = {}): WordTone[] {
  const tones = word.map((s) => s.tone);
  word.forEach(({ hanzi }, i) => {
    if (hanzi !== '不' && hanzi !== '一') return;
    if (hanzi === '一' && options.keepYi) return;
    const next = word[i + 1];
    if (i > 0 && next && word[i - 1]!.hanzi === next.hanzi) {
      tones[i] = 5;
      return;
    }
    // 个 is written neutral in 一个 but behaves as the fourth tone it comes from.
    const nextTone = next?.hanzi === '个' ? 4 : next?.tone;
    if (nextTone === undefined || nextTone === 5) return;
    if (nextTone === 4) tones[i] = 2;
    else tones[i] = 4;
  });
  return tones.map((tone, i) => (tone === 3 && tones[i + 1] === 3 ? 2 : tone));
}
