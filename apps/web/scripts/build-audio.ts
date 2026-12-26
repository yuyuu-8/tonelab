/**
 * Prepares the speakers' recordings of Audio-CMN for the site (macOS: needs `afconvert`):
 *
 *   git clone --depth 1 https://github.com/hugolpz/audio-cmn
 *   pnpm --filter @tonelab/web audio <audio-cmn dir>
 *
 * Writes public/audio/{words,syllables} and the list of them, packages/reading/data/recordings.txt.
 */
import { execFile } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { GLOSS_SHARDS, numbered, wordFile, type GlossShard } from '@tonelab/reading';
import { createMp3Encoder } from 'wasm-media-encoders';
import { WORDS } from '../src/words/words';

/**
 * Words with several readings and the one on the recording. Full tones were checked with the tone
 * model; for neutral endings this is the everyday reading. Other such words are left out.
 */
const READINGS = `东西 dōng xi|便宜 pián yi|告诉 gào su|地方 dì fang|多少 duō shao|大夫 dài fu
妻子 qī zi|孙子 sūn zi|故事 gù shi|狮子 shī zi|生意 shēng yi|管子 guǎn zi|工夫 gōng fu|结实 jiē shi
媳妇 xí fu|起来 qǐ lai|本事 běn shi|裁缝 cái feng|好吃 hǎo chī|教授 jiào shòu|结果 jié guǒ
重点 zhòng diǎn|尽量 jìn liàng|尽快 jǐn kuài|播种 bō zhòng|当时 dāng shí|恶心 ě xīn|澄清 chéng qīng`;

const RATE = 22050;
const source = process.argv[2];
if (!source) throw new Error('Usage: audio <audio-cmn dir>');
const root = path.join(import.meta.dirname, '..');
const data = path.join(root, '../../packages/reading/data');
const out = path.join(root, 'public/audio');

const load = (folder: string): GlossShard =>
  Object.assign(
    {},
    ...Array.from({ length: GLOSS_SHARDS }, (_, i) =>
      JSON.parse(readFileSync(path.join(data, `${folder}/${i}.json`), 'utf8')),
    ),
  );
const glosses = load('glosses');
const russian = load('glosses-ru');
const chosen = new Map(
  READINGS.split(/[|\n]/).map((line): [string, string] => {
    const [word, ...pinyin] = line.split(' ');
    const reading = pinyin.join(' ');
    if (!glosses[word!]?.some(([p]) => p === reading)) throw new Error(`No reading: ${line}`);
    return [word!, reading];
  }),
);
/** Syllables that some character of the dictionary has. */
const syllables = new Set(
  Object.entries(glosses)
    .filter(([word]) => [...word].length === 1)
    .flatMap(([, readings]) => readings.map(([pinyin]) => numbered(pinyin))),
);

const nameOf = (file: string) => file.normalize('NFC').replace(/^cmn-|\.mp3$/g, '');
const jobs: { from: string; to: string; line: string }[] = [];
for (const file of readdirSync(path.join(source, '64k/hsk'))) {
  const word = nameOf(file);
  const readings = new Set(glosses[word]?.map(([p]) => p.toLowerCase()));
  if ([...word].length < 2 || (readings.size !== 1 && !chosen.has(word))) continue;
  // BKRS may add a rare reading of its own; the recording belongs to the common one.
  const reading =
    chosen.get(word) ?? ((russian[word]?.length ?? 0) > 1 ? glosses[word]![0]![0] : null);
  const line = reading ? `${word} ${reading}` : word;
  jobs.push({ from: path.join(source, '64k/hsk', file), to: wordFile(word), line });
}
for (const file of readdirSync(path.join(source, '64k/syllabs'))) {
  const syllable = nameOf(file);
  if (syllables.has(syllable))
    jobs.push({
      from: path.join(source, '64k/syllabs', file),
      to: `syllables/${syllable}.mp3`,
      line: syllable,
    });
}

/** Re-encoding blurs quiet syllable ends, and those carry the tone: practice words stay as they are. */
const untouched = new Set(WORDS.map(({ hanzi }) => wordFile(hanzi)));

rmSync(out, { recursive: true, force: true });
for (const folder of ['words', 'syllables']) mkdirSync(path.join(out, folder), { recursive: true });
writeFileSync(
  path.join(out, 'LICENSE.txt'),
  `Recordings from Audio-CMN (https://github.com/hugolpz/audio-cmn/), CC BY-SA 4.0, 2015:
Chen Wang, Yue Tan, Nicolas Vion, Hugo Pierre Lopez.
https://creativecommons.org/licenses/by-sa/4.0/
Changes: a selection, files renamed (words: code points of the characters), most re-encoded to 32 kbit/s.
Speakers: Chen Wang (syllables), Yue Tan (words).
`,
);

const run = promisify(execFile);
const tmp = mkdtempSync(path.join(tmpdir(), 'tonelab-audio-'));
const lines: string[] = [];
let bytes = 0;
const queue = jobs.values();
async function work(id: number) {
  const encoder = await createMp3Encoder();
  const wav = path.join(tmp, `${id}.wav`);
  for (const { from, to, line } of queue) {
    if (untouched.has(to)) {
      copyFileSync(from, path.join(out, to));
      bytes += statSync(from).size;
      lines.push(line);
      continue;
    }
    await run('afconvert', ['-f', 'WAVE', '-d', `LEI16@${RATE}`, '-c', '1', from, wav]);
    const file = readFileSync(wav);
    const start = file.indexOf('data') + 8;
    const samples = new Float32Array((file.length - start) >> 1);
    for (let i = 0; i < samples.length; i++) samples[i] = file.readInt16LE(start + i * 2) / 0x8000;
    if (samples.length < RATE / 5 || !samples.some((s) => Math.abs(s) > 0.02)) {
      console.warn(`Left out, silent or cut: ${line}`);
      continue;
    }
    encoder.configure({ sampleRate: RATE, channels: 1, bitrate: 32 });
    // The encoder reuses its buffer, so every part is copied.
    const mp3 = Buffer.concat([
      Buffer.from(encoder.encode([samples])),
      Buffer.from(encoder.finalize()),
    ]);
    writeFileSync(path.join(out, to), mp3);
    bytes += mp3.length;
    lines.push(line);
  }
}
await Promise.all(Array.from({ length: 6 }, (_, id) => work(id)));
rmSync(tmp, { recursive: true });
writeFileSync(path.join(data, 'recordings.txt'), `${lines.sort().join('\n')}\n`);
console.log(`${lines.length} recordings, ${(bytes / 1e6).toFixed(1)} MB`);
