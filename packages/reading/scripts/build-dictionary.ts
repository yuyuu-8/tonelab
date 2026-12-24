/**
 * Builds data/lexicon.txt and data/glosses/*.json. Sources and licences: DATA.md.
 *   pnpm --filter @tonelab/reading dictionary <cedict_ts.u8> <complete.json> <jieba dict.txt>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { GLOSS_SHARDS, glossShard, type Gloss, type GlossShard } from '../src/glosses';
import { parseLexicon } from '../src/lexicon';
import { splitRun } from '../src/segment';
import { markPinyin } from './pinyin';

interface HskWord {
  simplified: string;
  level: string[];
  forms: { transcriptions: { numeric: string }; meanings: string[] }[];
}

const [cedictPath, hskPath, freqPath] = process.argv.slice(2);
if (!cedictPath || !hskPath || !freqPath)
  throw new Error('Usage: dictionary <cedict_ts.u8> <complete.json> <jieba dict.txt>');

const ALL_HAN = /^\p{Script=Han}+$/u;
/** Readings a learner rarely wants first: surnames and pointers to another spelling. */
const SECONDARY = /^(surname |(old |archaic |Japanese )?variant of |used in |see )/;

/** `個|个[ge4]` -> `个 (gè)`, `愛好[ai4 hao4]` -> `愛好 (ài hào)`. */
const cleanMeaning = (text: string) =>
  text
    .replace(/[^\s|,;:()[\]]+\|([^\s|,;:()[\]]+)/gu, '$1')
    .replace(/\[([A-Za-z0-9: ]+)\]/g, (_, p: string) => ` (${markPinyin(p)})`);

const glosses = new Map<string, Gloss[]>();
const isName = new Map<string, boolean>();
const addGloss = (word: string, numeric: string, meanings: string[]) => {
  const list = glosses.get(word) ?? [];
  glosses.set(word, list);
  const pinyin = markPinyin(numeric);
  const same = list.find((g) => g[0] === pinyin);
  const clean = meanings.map(cleanMeaning);
  if (same) same[1].push(...clean.filter((m) => !same[1].includes(m)));
  else list.push([pinyin, clean]);
  isName.set(word, (isName.get(word) ?? false) || /^[A-Z]/.test(numeric));
};

for (const line of readFileSync(cedictPath, 'utf8').split(/\r?\n/)) {
  const match = /^\S+ (\S+) \[([^\]]*)\] \/(.*)\/$/.exec(line);
  if (match && ALL_HAN.test(match[1]!)) addGloss(match[1]!, match[2]!, match[3]!.split('/'));
}

/**
 * HSK 3.0 levels hold more words, so they are matched by the size of the vocabulary:
 * 500 and 1272 words by its levels 1 and 2 against 600 and 1200 by levels 3 and 4 of HSK 2.0.
 */
const FROM_HSK3 = [0, 3, 4, 5, 6, 6, 6];

const levels = new Map<string, number>();
const approx = new Map<string, number>();
for (const word of JSON.parse(readFileSync(hskPath, 'utf8')) as HskWord[]) {
  const old = word.level.filter((l) => l.startsWith('old-')).map((l) => Number(l.slice(4)));
  if (!ALL_HAN.test(word.simplified)) continue;
  const recent = word.level.filter((l) => /^new-[1-6]$/.test(l)).map((l) => Number(l.slice(4)));
  if (recent.length) approx.set(word.simplified, FROM_HSK3[Math.min(...recent)]!);
  if (!old.length) continue;
  levels.set(word.simplified, Math.min(...old));
  if (!glosses.has(word.simplified))
    for (const form of word.forms)
      addGloss(word.simplified, form.transcriptions.numeric, form.meanings);
}

const freqs = new Map<string, number>();
for (const line of readFileSync(freqPath, 'utf8').split('\n')) {
  const [word, freq] = line.split(' ');
  if (word && freq) freqs.set(word, Number(freq));
}

const words = [...glosses.keys()].sort();
const render = () =>
  words
    .map((word) =>
      [
        word,
        freqs.get(word) ?? 0,
        levels.get(word) ?? (approx.has(word) ? `~${approx.get(word)}` : undefined),
        isName.get(word) && !levels.has(word) && 'n',
      ]
        .filter((x) => x !== undefined && x !== false)
        .join(' '),
    )
    .join('\n') + '\n';

// The HSK list has phrases such as 打篮球 but not 篮球 alone: the parts are taught at that level.
// Level 6 phrases are mostly idioms, whose parts are not taught as words.
const INHERIT_UP_TO = 5;
/** Parts that are words by themselves, but with another meaning than inside the phrase. */
const NOT_INHERITED = new Set('自行 会儿 来得 不及 不得 不见 不住 不定 麦克 牛仔'.split(' '));
const draft = parseLexicon(render());
const inherited: string[] = [];
for (const [phrase, level] of [...levels].sort((a, b) => a[1] - b[1])) {
  if ([...phrase].length < 3 || level > INHERIT_UP_TO) continue;
  for (const part of splitRun(phrase, draft, phrase))
    if ([...part].length > 1 && !levels.has(part) && !NOT_INHERITED.has(part)) {
      levels.set(part, level);
      inherited.push(`${part}:${level}`);
    }
}

const out = new URL('../data/', import.meta.url);
writeFileSync(new URL('lexicon.txt', out), render());
const shards: GlossShard[] = Array.from({ length: GLOSS_SHARDS }, () => ({}));
for (const word of words) {
  const readings = glosses.get(word)!;
  const rank = (g: Gloss) =>
    /^\p{Lu}/u.test(g[0]) || g[1].every((m) => SECONDARY.test(m)) ? 1 : 0;
  shards[glossShard(word)]![word] = readings.sort((a, b) => rank(a) - rank(b));
}
shards.forEach((shard, i) =>
  writeFileSync(new URL(`glosses/${i}.json`, out), JSON.stringify(shard)),
);
console.log(`${words.length} words, ${levels.size} with an HSK level`);
console.log(`Level inherited from a phrase (${inherited.length}): ${inherited.join(' ')}`);
