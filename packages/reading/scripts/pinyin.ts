const MARKS: Record<string, string> = {
  a: 'āáǎà',
  e: 'ēéěè',
  i: 'īíǐì',
  o: 'ōóǒò',
  u: 'ūúǔù',
  ü: 'ǖǘǚǜ',
};

/** CC-CEDICT syllable to tone marks: `lu:4` -> `lǜ`, `ma5` -> `ma`. */
function markSyllable(syllable: string): string {
  const match = /^([A-Za-z:]+)([1-5])$/.exec(syllable);
  if (!match) return syllable;
  const letters = match[1]!.replace(/u:/g, 'ü').replace(/U:/g, 'Ü');
  const tone = Number(match[2]);
  if (tone === 5) return letters;
  const lower = letters.toLowerCase();
  // The mark goes on a or e, on the o of ou, otherwise on the last vowel.
  let at = lower.search(/[ae]/);
  if (at < 0) at = lower.indexOf('ou');
  if (at < 0) at = Math.max(...[...'iouü'].map((v) => lower.lastIndexOf(v)));
  if (at < 0) return letters;
  const marked = MARKS[lower[at]!]![tone - 1]!;
  const isUpper = letters[at] !== lower[at];
  return letters.slice(0, at) + (isUpper ? marked.toUpperCase() : marked) + letters.slice(at + 1);
}

export function markPinyin(numeric: string): string {
  return numeric.split(' ').map(markSyllable).join(' ');
}
