/**
 * Builds data/glosses-ru/*.json from a BKRS dump, for the words that data/glosses has.
 *   pnpm --filter @tonelab/reading russian <dabkrs_YYMMDD, unpacked>
 */
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { GLOSS_SHARDS, glossShard, type GlossShard } from '../src/glosses';
import { parseBasics, russianGlosses } from './bkrs';

const path = process.argv[2];
if (!path) throw new Error('Usage: russian <unpacked dabkrs file>');
const data = new URL('../data/', import.meta.url);
const english = Array.from(
  { length: GLOSS_SHARDS },
  (_, i) => JSON.parse(readFileSync(new URL(`glosses/${i}.json`, data), 'utf8')) as GlossShard,
);
const found = new Map<string, GlossShard[string]>();

let word = '';
let lines: string[] = [];
const flush = () => {
  const known = word && english[glossShard(word)]![word];
  if (known && lines.length > 1) {
    const glosses = russianGlosses(lines[0]!, lines.slice(1).join('\n'), known);
    // An article without a word of Russian (a bare reference) is no better than the English one.
    if (/[а-яё]/i.test(JSON.stringify(glosses))) found.set(word, glosses);
  }
  lines = [];
};
for await (const line of createInterface({ input: createReadStream(path) })) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (/^\s/.test(line)) lines.push(line.trim());
  else {
    flush();
    word = line.trim();
  }
}
flush();

// The commonest characters: BKRS starts them with literary senses and buries the everyday ones.
const basics = parseBasics(readFileSync(new URL('russian-basics.txt', import.meta.url), 'utf8'));
for (const [basic, glosses] of basics) {
  const known = english[glossShard(basic)]![basic];
  for (const [pinyin] of glosses)
    if (!known?.some((g) => g[0] === pinyin)) throw new Error(`${basic}: no reading ${pinyin}`);
  found.set(basic, glosses);
}

// "см. X" is of no use on a card: show the translation of X itself.
let resolved = 0;
for (const [from, glosses] of found) {
  const senses = glosses.flatMap(([, list]) => list);
  const target =
    senses.length === 1 && /^(?:см|сокр\. вм|вм)\. (\p{Script=Han}+)$/u.exec(senses[0]!)?.[1];
  const translation = target && found.get(target);
  if (!translation) continue;
  found.set(from, [[glosses[0]![0], translation.flatMap(([, list]) => list).slice(0, 6)]]);
  resolved++;
}

mkdirSync(new URL('glosses-ru/', data), { recursive: true });
let total = 0;
english.forEach((shard, i) => {
  const russian: GlossShard = {};
  for (const w of Object.keys(shard)) {
    total++;
    if (found.has(w)) russian[w] = found.get(w)!;
  }
  writeFileSync(new URL(`glosses-ru/${i}.json`, data), JSON.stringify(russian));
});
console.log(
  `${found.size} of ${total} words have Russian glosses, ${basics.size} by hand, ${resolved} by reference`,
);
