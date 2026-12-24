/**
 * Segmentation quality on a Universal Dependencies treebank, against Intl.Segmenter.
 *   pnpm --filter @tonelab/reading evaluate <zh_gsdsimp-ud-test.conllu>
 */
import { readFileSync } from 'node:fs';
import { isHan, parseLexicon, segment } from '../src/index';

const path = process.argv[2];
if (!path) throw new Error('Usage: evaluate <treebank.conllu>');
const lexicon = parseLexicon(readFileSync(new URL('../data/lexicon.txt', import.meta.url), 'utf8'));
const sentences = readFileSync(path, 'utf8')
  .split('\n\n')
  .map((block) => [...block.matchAll(/^\d+\t([^\t]+)/gm)].map((m) => m[1]!))
  .filter((words) => words.length);

const intl = new Intl.Segmenter('zh', { granularity: 'word' });
const methods: Record<string, (text: string) => string[]> = {
  dictionary: (text) => segment(text, lexicon),
  'Intl.Segmenter': (text) => [...intl.segment(text)].map((s) => s.segment),
};

const spans = (words: string[]) => {
  let at = 0;
  return words
    .map((word) => ({ word, start: at, end: (at += word.length) }))
    .filter((s) => isHan(s.word));
};
const percent = (x: number) => (100 * x).toFixed(1);

for (const [name, split] of Object.entries(methods)) {
  let gold = 0;
  let found = 0;
  let right = 0;
  let known = 0;
  let crossing = 0;
  for (const words of sentences) {
    const expected = spans(words);
    const actual = spans(split(words.join('')));
    const keys = new Set(expected.map((s) => `${s.start}-${s.end}`));
    gold += expected.length;
    found += actual.length;
    for (const a of actual) {
      if (keys.has(`${a.start}-${a.end}`)) right++;
      if (lexicon.entries.has(a.word)) known++;
      // Overlaps a real word without containing it or being inside it: a plainly wrong cut.
      const wrong = expected.some(
        (e) =>
          e.start < a.end &&
          a.start < e.end &&
          !(e.start <= a.start && a.end <= e.end) &&
          !(a.start <= e.start && e.end <= a.end),
      );
      if (wrong) crossing++;
    }
  }
  const f1 = (2 * right) / (gold + found);
  console.log(
    `${name}: F1 ${percent(f1)}, in the dictionary ${percent(known / found)} %, ` +
      `cut across a real word ${((100 * crossing) / found).toFixed(2)} % (${gold} words)`,
  );
}
