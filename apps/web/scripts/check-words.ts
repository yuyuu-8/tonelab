/**
 * Grades the speaker's recording of every practice word with the shipped scoring code, both with
 * and without a known voice register. macOS: needs `afconvert`.
 *   pnpm --filter @tonelab/web check-words
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildContour, scoreWord, trackPitch } from '@tonelab/pitch';
import { groupOf, recordingFor, spokenOf, WORDS } from '../src/words/words';

/** Yue Tan's register, `speakerCenter` of their single syllables. */
const CENTER_HZ = 254;
const wav = path.join(tmpdir(), `tonelab-check-${process.pid}.wav`);
let bad = 0;
const groups = new Map<string, number>();
for (const word of WORDS) {
  const mp3 = path.join(import.meta.dirname, '../public/audio', recordingFor(word));
  const fail = (why: string) => {
    bad++;
    console.log(`${word.hanzi} ${word.tones}: ${why}`);
  };
  groups.set(groupOf(word), (groups.get(groupOf(word)) ?? 0) + 1);
  if (!existsSync(mp3)) {
    fail('no recording');
    continue;
  }
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16', '-c', '1', mp3, wav]);
  const file = readFileSync(wav);
  const start = file.indexOf('data') + 8;
  const samples = new Float32Array((file.length - start) >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = file.readInt16LE(start + i * 2) / 0x8000;
  const frames = trackPitch(samples, file.readUInt32LE(file.indexOf('fmt ') + 12));
  const spoken = spokenOf(word);
  for (const center of [CENTER_HZ, null]) {
    const score = scoreWord(frames, buildContour(frames), spoken, center);
    const wrong = score?.syllables.some((s) => s?.verdict === 'off');
    if (!score?.separated) fail('syllables not separated');
    else if (wrong)
      fail(score.syllables.map((s) => (s ? `${s.verdict}, like ${s.closest}` : '-')).join(' | '));
  }
}
rmSync(wav, { force: true });
console.log([...groups].map(([group, count]) => `${group}: ${count}`).join(', '));
console.log(`${WORDS.length} words, ${bad} remarks`);
