/**
 * Tracks the pitch of every usable recording of the audio-cmn corpus (macOS: needs `afconvert`).
 *
 *   git clone --depth 1 https://github.com/hugolpz/audio-cmn
 *   curl -O https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz && gunzip *.gz
 *   pnpm --filter @tonelab/pitch corpus <audio-cmn dir> <cedict file>
 *
 * Writes .corpus/frames.json (gitignored). About a minute on 8 cores.
 */
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trackPitch } from '../src/tracker.js';
import { corpusFile, type Take } from './corpus.js';

const [audioDir, dictionary, shardArg, outArg] = process.argv.slice(2);
if (!audioDir || !dictionary) throw new Error('Usage: corpus <audio-cmn dir> <cedict file>');

type Source = Pick<Take, 'speaker' | 'text' | 'tones'> & { file: string };

function listSources(): Source[] {
  const readings = new Map<string, Set<string>>();
  for (const line of readFileSync(dictionary!, 'utf8').split('\n')) {
    const entry = /^\S+ (\S+) \[([^\]]+)\]/.exec(line);
    if (!entry) continue;
    const [, word, pinyin] = entry as unknown as [string, string, string];
    if (!readings.has(word)) readings.set(word, new Set());
    readings.get(word)!.add(pinyin.toLowerCase());
  }
  const words = path.join(audioDir!, '64k', 'hsk');
  const syllables = path.join(audioDir!, '64k', 'syllabs');
  return [
    ...readdirSync(words).flatMap((name): Source[] => {
      const text = name.normalize('NFC').replace(/^cmn-|\.mp3$/g, '');
      if (!/^[\u4e00-\u9fff]{1,4}$/.test(text)) return [];
      const pinyin = [...(readings.get(text) ?? [])];
      const tones = new Set(pinyin.map((p) => p.replace(/[^1-5]/g, '')));
      // Only words with one possible reading, one syllable per character.
      const [only] = tones;
      if (tones.size !== 1 || only!.length !== text.length || pinyin.some((p) => p.includes('r5')))
        return [];
      return [{ speaker: 'tan', text, tones: only!, file: path.join(words, name) }];
    }),
    ...readdirSync(syllables).flatMap((name): Source[] => {
      const match = /^cmn-([a-zü]+)([1-4])\.mp3$/.exec(name.normalize('NFC'));
      if (!match) return [];
      const [, text, tones] = match as unknown as [string, string, string];
      return [{ speaker: 'wang', text, tones, file: path.join(syllables, name) }];
    }),
  ];
}

function track({ file, ...source }: Source, wav: string): Take {
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16', '-c', '1', file, wav]);
  const buf = readFileSync(wav);
  const start = buf.indexOf('data') + 8;
  const rate = buf.readUInt32LE(buf.indexOf('fmt ') + 12);
  const samples = new Float32Array((buf.length - start) >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(start + i * 2) / 0x8000;
  const frames = trackPitch(samples, rate);
  return {
    ...source,
    hz: frames.map((f) => (f.hz === null ? 0 : Number(f.hz.toFixed(1)))),
    db: frames.map((f) => Number((20 * Math.log10(f.rms + 1e-9)).toFixed(1))),
  };
}

if (shardArg) {
  const [shard, shards] = shardArg.split('/').map(Number) as [number, number];
  const takes = listSources()
    .filter((_, i) => i % shards === shard)
    .map((source) => track(source, `${outArg}.wav`));
  writeFileSync(outArg!, JSON.stringify(takes));
} else {
  const tmp = mkdtempSync(path.join(tmpdir(), 'tonelab-corpus-'));
  const shards = Math.max(1, Math.min(8, availableParallelism() - 1));
  const parts = await Promise.all(
    Array.from(
      { length: shards },
      (_, i) =>
        new Promise<Take[]>((resolve, reject) => {
          const out = path.join(tmp, `${i}.json`);
          const args = [...process.execArgv, fileURLToPath(import.meta.url)];
          execFile(
            process.execPath,
            [...args, audioDir, dictionary, `${i}/${shards}`, out],
            (error) => (error ? reject(error) : resolve(JSON.parse(readFileSync(out, 'utf8')))),
          );
        }),
    ),
  );
  rmSync(tmp, { recursive: true });
  const takes = parts
    .flat()
    .sort((a, b) => (a.speaker + a.text + a.tones < b.speaker + b.text + b.tones ? -1 : 1));
  mkdirSync(path.dirname(corpusFile), { recursive: true });
  writeFileSync(corpusFile, JSON.stringify(takes));
  console.log(`${takes.length} recordings -> ${corpusFile}`);
}
