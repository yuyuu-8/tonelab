const MARKS: Record<string, string> = {
  '\u0304': '1',
  '\u0301': '2',
  '\u030c': '3',
  '\u0300': '4',
};

/** `lǜ` -> `lü4`; without a mark the tone is neutral: `de` -> `de5`. */
export function numbered(syllable: string): string {
  let tone = '5';
  const plain = syllable
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0304\u0301\u030c\u0300]/g, (mark) => {
      tone = MARKS[mark]!;
      return '';
    });
  return plain.normalize('NFC') + tone;
}

const fold = (pinyin: string) => pinyin.toLowerCase().replace(/[\s'’]/g, '');

/** What was recorded: syllables (`ma1`), words, and the reading where dictionaries give several. */
export type Recordings = ReadonlyMap<string, string | null>;

/** One item per line: `ma1`, `高兴` or `东西 dōng xi`. */
export function parseRecordings(text: string): Recordings {
  return new Map(
    text
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const space = line.indexOf(' ');
        return space < 0 ? [line, null] : [line.slice(0, space), line.slice(space + 1)];
      }),
  );
}

/** File names are plain ASCII: `高兴` -> `9ad8-5174`. */
export const wordFile = (word: string) =>
  `words/${[...word].map((c) => c.codePointAt(0)!.toString(16)).join('-')}.mp3`;

/** The recording of this very reading, or null: a wrong reading is worse than none. */
export function recordingOf(recordings: Recordings, word: string, pinyin: string): string | null {
  if ([...word].length === 1) {
    const syllable = numbered(pinyin);
    return recordings.has(syllable) ? `syllables/${syllable}.mp3` : null;
  }
  const reading = recordings.get(word);
  if (reading === undefined) return null;
  return reading === null || fold(reading) === fold(pinyin) ? wordFile(word) : null;
}
