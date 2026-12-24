/** Energy dips deeper than this are all equally convincing, dB. */
const DIP_CAP_DB = 9;
/** From this depth on, the cut is moved to the very bottom of the dip, dB. */
const DIP_SNAP_DB = 6;
/** Frames this far below the loudest one count as a pause, dB. */
const PAUSE_BELOW_PEAK_DB = 25;
/** Final syllables are longer than the others by about this factor. */
const FINAL_LENGTHENING = 1.25;
/** Weight of the duration prior against the energy evidence. */
const DURATION_WEIGHT = 0.5;

export interface Segmentation {
  /** Frame ranges of the syllables, [start, end). Together they cover the whole input. */
  syllables: [number, number][];
  /** Depth of the energy dip at the least certain cut, dB. Infinity for one syllable. */
  minDipDb: number;
}

/**
 * Splits a word into `count` syllables by loudness alone.
 *
 * Pitch is deliberately not used: a method that sees the melody, such as DTW against a native
 * contour, moves the cut to where a wrong tone looks least wrong and so hides the mistake.
 *
 * Dynamic programming over cut positions: each cut is rewarded for sitting in an energy dip,
 * each syllable is penalised for an implausible share of the word. Pauses count for nothing.
 */
export function segmentSyllables(levelDb: readonly number[], count: number): Segmentation | null {
  const n = levelDb.length;
  if (count < 1 || n < count * 4) return null;
  if (count === 1) return { syllables: [[0, n]], minDipDb: Infinity };

  const level = levelDb.map((_, i) => {
    const around = levelDb.slice(Math.max(0, i - 1), i + 2);
    return around.reduce((s, v) => s + v, 0) / around.length;
  });
  const peakBefore = [...level];
  for (let i = 1; i < n; i++) peakBefore[i] = Math.max(peakBefore[i - 1]!, level[i]!);
  const peakAfter = [...level];
  for (let i = n - 2; i >= 0; i--) peakAfter[i] = Math.max(peakAfter[i + 1]!, level[i]!);
  const dip = (i: number) => Math.min(peakBefore[i]!, peakAfter[i]!) - level[i]!;

  // soundBefore[i]: frames of actual sound before frame i.
  const threshold = Math.max(...levelDb) - PAUSE_BELOW_PEAK_DB;
  const soundBefore = [0];
  for (const db of levelDb) soundBefore.push(soundBefore.at(-1)! + (db > threshold ? 1 : 0));
  const unit = soundBefore[n]! / (count - 1 + FINAL_LENGTHENING);
  const durationCost = (from: number, to: number, final: boolean) => {
    const ratio =
      (soundBefore[to]! - soundBefore[from]!) / (unit * (final ? FINAL_LENGTHENING : 1));
    return ratio < 0.15 ? Infinity : DURATION_WEIGHT * Math.log(ratio) ** 2;
  };

  // best[i]: lowest cost of the syllables so far, the last of them ending at frame i.
  let best = Array.from({ length: n + 1 }, (_, i) => durationCost(0, i, false));
  const cameFrom: number[][] = [];
  for (let k = 1; k < count; k++) {
    const final = k === count - 1;
    const next = new Array<number>(n + 1).fill(Infinity);
    const from = new Array<number>(n + 1).fill(0);
    for (let end = final ? n : k + 1; end <= n; end++) {
      for (let cut = k; cut < end; cut++) {
        const cost =
          best[cut]! - Math.min(DIP_CAP_DB, dip(cut)) / DIP_CAP_DB + durationCost(cut, end, final);
        if (cost < next[end]!) {
          next[end] = cost;
          from[end] = cut;
        }
      }
    }
    best = next;
    cameFrom.push(from);
  }
  if (best[n] === Infinity) return null;

  const cuts: number[] = [];
  for (let k = cameFrom.length - 1, end = n; k >= 0; k--) {
    end = cameFrom[k]![end]!;
    cuts.unshift(end);
  }
  const settled = cuts.map((cut) => {
    if (dip(cut) < DIP_SNAP_DB) return cut;
    let i = cut;
    while (i > 1 && level[i - 1]! < level[i]!) i--;
    while (i < n - 1 && level[i + 1]! < level[i]!) i++;
    return i;
  });
  const edges = [0, ...settled, n];
  if (edges.some((e, i) => i > 0 && e <= edges[i - 1]!)) return null;
  return {
    syllables: settled.concat(n).map((end, i) => [edges[i]!, end]),
    minDipDb: Math.min(...settled.map(dip)),
  };
}
