/**
 * Analyses a /check session saved by the dev server.
 * Run: pnpm --filter @tonelab/web analyze [session-dir]   (defaults to the newest session)
 * Prints a per-take table and writes report.html with every contour drawn over its template.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildContour,
  closestTone,
  meanPitch,
  median,
  scoreTone,
  shapeOf,
  speakerCenter,
  trackPitch,
  type PitchFrame,
  type PitchHistory,
  type Tone,
} from '@tonelab/pitch';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.diagnostics');
const dir = process.argv[2] ?? path.join(root, readdirSync(root).sort().at(-1)!);

interface Take {
  step: { kind: 'silence' } | { kind: 'tone'; tone: Tone; take: number };
  heard: boolean;
  sampleRate: number;
  deviceLabel: string;
  userAgent: string;
  frames: PitchFrame[];
}

function readWav(file: string): Float32Array {
  const buf = readFileSync(file);
  const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
  return Float32Array.from(pcm, (v) => v / 0x8000);
}

const db = (rms: number) => (rms > 0 ? (20 * Math.log10(rms)).toFixed(0) : '-inf');
const VOICED_RMS = 0.01;

const names = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && f !== 'done.json' && f !== 'report.json')
  .sort();
const first = JSON.parse(readFileSync(path.join(dir, names[0]!), 'utf8')) as Take;
console.log(`Session: ${dir}`);
console.log(`Device:  ${first.deviceLabel || '(unknown)'} @ ${first.sampleRate} Hz`);
console.log(`Browser: ${first.userAgent}\n`);

// The whole session calibrates the speaker's register, as practice does in the app.
const history: PitchHistory = {};
for (const file of names) {
  const { step, frames } = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as Take;
  const hz = step.kind === 'tone' ? meanPitch(buildContour(frames)) : null;
  if (step.kind === 'tone' && hz !== null) (history[step.tone] ??= []).push(hz);
}
const centerHz = speakerCenter(history);
console.log(`Middle of the voice: ${centerHz ? `${centerHz.toFixed(0)} Hz` : 'unknown'}\n`);

const rows: Record<string, unknown>[] = [];
const charts: string[] = [];
const confusion = new Map<string, number>();

for (const file of names) {
  const name = file.replace(/\.json$/, '');
  const take = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as Take;
  const { frames } = take;
  const rmsAll = frames.map((f) => f.rms);

  if (take.step.kind === 'silence') {
    const pitched = frames.filter((f) => f.hz !== null).length;
    const loudPitched = frames.filter((f) => f.hz !== null && f.rms >= VOICED_RMS).length;
    console.log(
      `Noise floor: median ${db(median(rmsAll))} dBFS, max ${db(Math.max(...rmsAll))} dBFS ` +
        `(gate is ${db(VOICED_RMS)} dBFS). Frames with a pitch: ${pitched}/${frames.length}, ` +
        `of them above the gate (would be drawn): ${loudPitched}.\n`,
    );
    rows.push({
      name,
      noiseMedianDb: db(median(rmsAll)),
      noiseMaxDb: db(Math.max(...rmsAll)),
      loudPitched,
    });
    continue;
  }

  // Raw track quality, before any cleanup.
  const raw = frames.map((f) => (f.rms >= VOICED_RMS ? f.hz : null));
  const voicedIdx = raw.flatMap((v, i) => (v !== null ? [i] : []));
  const span = voicedIdx.length ? [voicedIdx[0]!, voicedIdx.at(-1)!] : null;
  let gaps = 0;
  let octaveJumps = 0;
  if (span) {
    for (let i = span[0]!; i <= span[1]!; i++) if (raw[i] === null) gaps++;
    for (let i = 1; i < voicedIdx.length; i++) {
      const ratio = raw[voicedIdx[i]!]! / raw[voicedIdx[i - 1]!]!;
      if (ratio > 1.8 || ratio < 0.55) octaveJumps++;
    }
  }
  const voicedRms = voicedIdx.map((i) => frames[i]!.rms);

  const contour = buildContour(frames);
  const expected = take.step.tone;
  const own = scoreTone(contour, expected, centerHz);
  const best = own ? closestTone(shapeOf(own.user), centerHz !== null) : null;
  const st = contour.points.flatMap((p) => (p.st !== null ? [p.st] : []));

  // Cross-check: the same audio tracked offline must agree with what the browser tracked live.
  let offlineDiff = NaN;
  try {
    const offline = buildContour(
      trackPitch(readWav(path.join(dir, `${name}.wav`)), take.sampleRate),
    );
    const off = scoreTone(offline, expected, centerHz);
    if (off && own)
      offlineDiff = Math.sqrt(
        off.user.reduce((s, v, i) => s + (v - own.user[i]!) ** 2, 0) / off.user.length,
      );
  } catch {
    /* no wav */
  }

  if (best) confusion.set(`${expected}->${best}`, (confusion.get(`${expected}->${best}`) ?? 0) + 1);
  rows.push({
    name,
    voiced: voicedIdx.length,
    spanMs: span ? (span[1]! - span[0]! + 1) * 10 : 0,
    gaps,
    octJumps: octaveJumps,
    levelDb: voicedRms.length ? db(median(voicedRms)) : '-',
    refHz: contour.refHz ? Math.round(contour.refHz) : '-',
    rangeSt: st.length ? (Math.max(...st) - Math.min(...st)).toFixed(1) : '-',
    rise: own ? own.rise.toFixed(1) : '-',
    distance: own ? own.distance.toFixed(1) : '-',
    verdict: own?.verdict ?? '-',
    advice: own?.advice ?? '',
    best: best ?? '-',
    liveVsOffline: Number.isNaN(offlineDiff) ? '-' : offlineDiff.toFixed(2),
  });

  if (own) {
    const W = 300;
    const H = 150;
    const line = (values: number[]) =>
      values
        .map(
          (v, i) =>
            `${((i / (values.length - 1)) * W).toFixed(1)},${(H / 2 - (v / 12) * (H / 2)).toFixed(1)}`,
        )
        .join(' ');
    // Raw (uncleaned) voiced points over the same span, to see what cleanup hid.
    const refHz = centerHz ?? contour.refHz!;
    const dots = span
      ? voicedIdx
          .map((i) => {
            const x = ((i - span[0]!) / Math.max(1, span[1]! - span[0]!)) * W;
            const y = H / 2 - ((12 * Math.log2(raw[i]! / refHz)) / 12) * (H / 2);
            return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6"/>`;
          })
          .join('')
      : '';
    charts.push(
      `<figure><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
        `<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#ccc"/>` +
        `<polyline points="${line(own.reference)}" fill="none" stroke="#bbb" stroke-width="8" stroke-linecap="round"/>` +
        `<g fill="#39f" opacity="0.6">${dots}</g>` +
        `<polyline points="${line(own.user)}" fill="none" stroke="#d33" stroke-width="2.5"/></svg>` +
        `<figcaption>${name}<br>${own.verdict}, distance ${own.distance.toFixed(1)} · rise ${own.rise.toFixed(1)} · best fit: tone ${best} ${best === expected ? '✓' : '✗'}</figcaption></figure>`,
    );
  }
}

console.table(rows.filter((r) => 'voiced' in r));
console.log(
  'distance: deviation from the target tone, in SDs of the reference voice. gaps/octJumps are counted on the raw track.',
);
console.log('\nExpected -> closest tone:');
for (const [key, count] of [...confusion].sort())
  console.log(`  tone ${key.replace('->', ' -> tone ')}: ${count}`);

writeFileSync(path.join(dir, 'report.json'), JSON.stringify(rows, null, 2));
writeFileSync(
  path.join(dir, 'report.html'),
  `<!doctype html><meta charset="utf-8"><title>Tonelab check</title>` +
    `<style>body{font:13px system-ui;margin:16px;background:#fff;color:#222}main{display:grid;grid-template-columns:repeat(4,300px);gap:12px}figure{margin:0;border:1px solid #ddd;padding:6px}figcaption{color:#555}</style>` +
    `<p>Red: cleaned contour. Blue dots: raw pitch frames. Grey: tone template. ±12 semitones.</p><main>${charts.join('')}</main>`,
);
console.log(`\nCharts: ${path.join(dir, 'report.html')}`);
