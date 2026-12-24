import type { Gloss } from '../src/glosses';

/** Tags of the Lingvo DSL markup used by BKRS. Other brackets belong to the text. */
const TAGS = /\[\/?(?:m\d?|\*|ex|i|b|c|p|u|s|sub|sup|ref|url|com|trn|lang)(?: [^\]]*)?\]/g;
/** Latin letters with tone marks, as in `gāoxìng`, `-de`, `xī'ān`. */
const PINYIN = /^-?[a-zāáǎàēéěèīíǐìōóǒòūúǔùüǖǘǚǜńňǹ'’\s]+$/i;
/** Words and senses a learner will not meet in a modern text. `*` marks Old Chinese. */
const ARCHAIC =
  /^(?:\*|(?:устар|уст|стар|среднекит|диал|вм|ист|даос|будд|рит|миф|кит\. мед|яп|кор)\.)|^(?:собств|фам)\./;
/** What is left of a line that had only a label or a comment on spelling. */
const EMPTY =
  /^(?:собств|местоим|частица|служебная частица|[–-]? ?формообр|отрицание|упрощ\..*|I+)\.?$/i;
/** Labels that say nothing once the sense itself is read. */
const LABELS = /^(?:(?:гл|сущ|прил|нареч)\.(?:\s*\/\s*(?:гл|сущ|прил|наречие)\.?)?|наречие)\s*/;

const MAX_SENSES = 6;
const MAX_CHARS = 140;

interface Sense {
  reading: string | null;
  text: string;
  archaic: boolean;
  /** A grammar comment rather than a translation. */
  comment: boolean;
}

const plain = (line: string) =>
  line
    .replace(TAGS, '')
    .replace(/\\([[\]])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

function shorten(text: string): string {
  if (text.length <= MAX_CHARS) return text;
  const cut = text.slice(0, MAX_CHARS);
  // Prefer the end of a synonym that is not inside parentheses.
  for (let at = cut.length - 1; at > MAX_CHARS / 3; at--) {
    if (!/[;,]/.test(cut[at]!)) continue;
    const part = cut.slice(0, at);
    if (part.split('(').length === part.split(')').length) return part;
  }
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

function readSenses(body: string): Sense[] {
  const senses: Sense[] = [];
  let section: string | null = null;
  const lines = body
    .replace(/\[\*\][\s\S]*?\[\/\*\]/g, '')
    .replace(/\[ex\][\s\S]*?\[\/ex\]/g, '')
    .replace(/\[\/m\]|\[m\d?\]/g, '\n')
    .split('\n');
  for (const line of lines) {
    let reading: string | null = null;
    const rest = line.replace(/\[b\](.*?)\[\/b\]/g, (_, bold: string) => {
      const word = plain(bold)
        .replace(/^(?:[IVX]+|[А-Я])(?=\s|$|-)\s*/, '')
        .replace(/^-/, '')
        .trim();
      if (!word) return '';
      if (!PINYIN.test(word)) return bold;
      reading ??= word;
      return '';
    });
    const text = plain(rest)
      .replace(/^[,\s]+/, '')
      .replace(/^(?:\d+|[а-я])\)[\s,]*/, '')
      .replace(LABELS, '')
      .replace(/^(?:\d+|[а-я])\)[\s,]*/, '')
      .replace(/^(?:[IVX]+ |[А-Г]\. |\. )/, '')
      .replace(/[;,.\s]+$/, (end) => (end.includes('...') ? '...' : ''));
    if (!/[а-яё\p{Script=Han}a-z]/iu.test(text)) {
      if (reading) section = reading; // A heading such as "II hào".
      continue;
    }
    if (EMPTY.test(text)) continue;
    const outside = plain(rest.replace(/\[i\][\s\S]*?\[\/i\]/g, ''))
      .replace(/^(?:\d+|[а-я])\)/, '')
      .replace(/\([^)]*\)/g, '');
    senses.push({
      reading: reading ?? section,
      text: shorten(text.replace(/^\*\s*/, '')),
      archaic: ARCHAIC.test(text),
      comment: !/[а-яё]{2}/i.test(outside),
    });
  }
  return senses;
}

const key = (pinyin: string) => pinyin.toLowerCase().replace(/[^\p{L}]/gu, '');

/**
 * Russian glosses in the shape of the English ones. `english` gives the readings and their order;
 * senses without a reading of their own belong to the first one BKRS names.
 */
export function russianGlosses(head: string, body: string, english: Gloss[]): Gloss[] {
  const all = readSenses(body);
  let senses = all.filter((s) => !s.archaic);
  if (!senses.length) senses = all;
  const translated = senses.filter((s) => !s.comment);
  if (translated.length) senses = translated;

  // Films and namesakes at the end of an ordinary word's article: 高兴 is also a Korean county.
  const isName = english.some(([pinyin]) => /^\p{Lu}/u.test(pinyin));
  const common = senses.filter((s) => !/^[«А-ЯЁ]/.test(s.text));
  if (!isName && common.length) senses = common;

  const main = head.split(/[,;]/)[0]!.trim();
  const groups = new Map<string, Gloss>();
  for (const sense of senses) {
    const reading = sense.reading ?? main;
    const known = english.find(([pinyin]) => key(pinyin) === key(reading));
    // A single reading is the same word even when the dictionaries disagree on a neutral tone.
    const pinyin = known?.[0] ?? (english.length === 1 ? english[0]![0] : reading);
    const group = groups.get(pinyin) ?? [pinyin, []];
    groups.set(pinyin, group);
    if (group[1].length < MAX_SENSES && !group[1].includes(sense.text)) group[1].push(sense.text);
  }
  const order = (g: Gloss) => {
    const at = english.findIndex(([pinyin]) => pinyin === g[0]);
    return at < 0 ? english.length : at;
  };
  return [...groups.values()].sort((a, b) => order(a) - order(b));
}

/** `字|pinyin: sense / sense|pinyin: sense`, one word per line: scripts/russian-basics.txt. */
export function parseBasics(text: string): Map<string, Gloss[]> {
  return new Map(
    text
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [word, ...readings] = line.split('|');
        return [
          word!,
          readings.map((r): Gloss => {
            const at = r.indexOf(': ');
            return [r.slice(0, at), r.slice(at + 2).split(' / ')];
          }),
        ];
      }),
  );
}
