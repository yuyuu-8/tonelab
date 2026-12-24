/**
 * Measures the shipped scoring code on recordings the model was not fitted on.
 * Run: pnpm --filter @tonelab/pitch evaluate
 *
 * Mistakes are simulated by asking for a tone the native speaker did not say.
 */
import { readFileSync } from 'node:fs';
import {
  scoreTone,
  scoreWord,
  speakerCenter,
  TONES,
  type PitchHistory,
  type ToneScore,
  type WordTone,
} from '../src/index.js';
import { meanPitch } from '../src/score.js';
import { contourOf, corpusFile, framesOf, heldOut, spoken, type Take } from './corpus.js';

const takes = JSON.parse(readFileSync(corpusFile, 'utf8')) as Take[];
const centers = Object.fromEntries(
  (['tan', 'wang'] as const).map((speaker) => {
    const history: PitchHistory = {};
    for (const take of takes) {
      if (take.speaker !== speaker || (take.text.length > 1 && speaker === 'tan')) continue;
      if (take.tones.length !== 1 || take.tones === '5') continue;
      const hz = meanPitch(contourOf(take));
      if (hz) (history[Number(take.tones) as 1] ??= []).push(hz);
    }
    return [speaker, speakerCenter(history)!];
  }),
);

const percent = (part: number, all: number) => `${((100 * part) / all).toFixed(1)}%`;
const unseen = takes.filter(heldOut);

for (const calibrated of [true, false]) {
  for (const length of [1, 2, 3, 4]) {
    const group = unseen.filter((t) => t.tones.length === length);
    let graded = 0;
    let gradable = 0;
    let recognised = 0;
    let great = 0;
    let falseAlarms = 0;
    let wordsWithAlarm = 0;
    let unclear = 0;
    let asked = 0;
    let caught = 0;
    for (const take of group) {
      const frames = framesOf(take);
      const contour = contourOf(take);
      const center = calibrated ? centers[take.speaker]! : null;
      const run = (tones: WordTone[]): (ToneScore | null)[] | null => {
        if (length === 1) return [scoreTone(contour, tones[0] as 1, center)];
        const word = scoreWord(frames, contour, tones, center);
        return word?.separated ? word.syllables : null;
      };
      const tones = spoken(take);
      if (tones[0] === 5 && length === 1) continue;
      gradable += tones.filter((t) => t !== 5).length;
      const scores = run(tones);
      if (!scores) {
        unclear++;
        continue;
      }
      let alarm = false;
      scores.forEach((score, i) => {
        if (!score) return;
        graded++;
        if (score.closest === score.tone) recognised++;
        if (score.verdict === 'great') great++;
        if (score.verdict === 'off') {
          falseAlarms++;
          alarm = true;
        }
        for (const wrong of TONES.filter((t) => t !== score.tone)) {
          asked++;
          if (run(tones.with(i, wrong))?.[i]?.verdict === 'off') caught++;
        }
      });
      if (alarm) wordsWithAlarm++;
    }
    console.log(
      `${calibrated ? 'calibrated  ' : 'uncalibrated'} ${length} syll, ${String(group.length).padStart(4)} takes: ` +
        `recognised ${percent(recognised, graded)}, great ${percent(great, graded)}, ` +
        `correct syllable called off ${percent(falseAlarms, graded)} (takes ${percent(wordsWithAlarm, group.length)}), ` +
        `wrong tone caught ${percent(caught, asked)}, ungraded syllables ${percent(gradable - graded, gradable)}, unsplit takes ${unclear}`,
    );
  }
}
