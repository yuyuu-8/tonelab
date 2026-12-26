import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  analyze,
  coverage,
  GLOSS_SHARDS,
  glossShard,
  levelOf,
  numbered,
  parseLexicon,
  parseRecordings,
  recordingOf,
  segment,
  type GlossShard,
} from '../src/index';
import { parseBasics, russianGlosses } from '../scripts/bkrs';
import { markPinyin } from '../scripts/pinyin';

const data = new URL('../data/', import.meta.url);
const lexicon = parseLexicon(readFileSync(new URL('lexicon.txt', data), 'utf8'));
const split = (text: string) => segment(text, lexicon).join('|');

describe('segment', () => {
  it('splits by meaning, not by the longest match', () => {
    expect(split('他说明天不能来上班')).toBe('他|说|明天|不能|来|上班');
    expect(split('北京大学生前来应聘')).toBe('北京|大学生|前来|应聘');
  });

  it('keeps every character, including text that is not Chinese', () => {
    const text = '我有 3 个iPhone，\n你呢？𠮷!';
    expect(segment(text, lexicon).join('')).toBe(text);
    expect(segment('', lexicon)).toEqual([]);
  });
});

describe('levels', () => {
  it('uses the HSK list first', () => {
    expect(levelOf('你好', lexicon)).toMatchObject({ level: 1 });
    expect(levelOf('经济', lexicon)).toEqual({ kind: 'listed', level: 4 });
  });

  it('takes the level of a phrase for a word listed only inside it', () => {
    expect(levelOf('篮球', lexicon)).toEqual({ kind: 'listed', level: 2 });
  });

  it('estimates transparent compounds by their hardest part', () => {
    expect(levelOf('这个', lexicon)).toEqual({ kind: 'estimated', level: 1 });
  });

  it('does not call an everyday word hard because the list has only a longer one', () => {
    for (const word of ['饭', '雨', '外面', '变'])
      expect(coverage(analyze(word, lexicon), 4).above).toEqual([]);
  });

  it('tells names from rare words', () => {
    expect(levelOf('上海', lexicon).kind).toBe('name');
    expect(levelOf('李', lexicon).kind).toBe('name');
    expect(levelOf('蹊跷', lexicon).kind).toBe('unlisted');
  });

  it('measures how much of a text is within a level', () => {
    const result = coverage(analyze('他住在上海，这很蹊跷，蹊跷！', lexicon), 4);
    expect(result.above).toEqual(['蹊跷']);
    expect(result.share).toBeCloseTo(1 - 2 / result.words);
    expect(coverage(analyze('OK, 123', lexicon), 1)).toEqual({ words: 0, share: 1, above: [] });
  });
});

describe('dictionary data', () => {
  const shards = Array.from(
    { length: GLOSS_SHARDS },
    (_, i) => JSON.parse(readFileSync(new URL(`glosses/${i}.json`, data), 'utf8')) as GlossShard,
  );

  it('has a gloss for every word of the lexicon', () => {
    expect(readdirSync(new URL('glosses', data))).toHaveLength(GLOSS_SHARDS);
    const missing = [...lexicon.entries.keys()].filter((w) => !shards[glossShard(w)]![w]?.length);
    expect(missing).toEqual([]);
  });

  it('shows the everyday reading before names', () => {
    expect(shards[glossShard('书')]!['书']![0]![0]).toBe('shū');
  });
});

describe('markPinyin', () => {
  it('puts the mark on the right vowel', () => {
    expect(markPinyin('lu:4 shui3 gui4 liu2 lou2 xue2 ma5 Bei3 r5')).toBe(
      'lǜ shuǐ guì liú lóu xué ma Běi r',
    );
  });
});

describe('russianGlosses', () => {
  it('sorts senses by reading and drops examples, labels and archaic senses', () => {
    const body =
      '[m1][b]I[/b] [p]гл.[/p][/m][m2]1) [b]hǎo[/b] хороший; [i]добрый[/i][/m]' +
      '[m3][*][ex]好人 хороший человек[/ex][/*][/m][m2]2) [p]уст.[/p] пригожий[/m]' +
      '[m1][b]II hào[/b][/m][m2]1) любить ([c][i]что-л.[/i][/c])[/m]';
    const english: [string, string[]][] = [
      ['hào', ['to like']],
      ['hǎo', ['good']],
    ];
    expect(russianGlosses('hǎo, hào', body, english)).toEqual([
      ['hào', ['любить (что-л.)']],
      ['hǎo', ['хороший; добрый']],
    ]);
  });

  it('leaves out films and places that share an ordinary word', () => {
    const body = '[m1]1) радоваться[/m][m1]-----[/m][b]gāoxīng[/b] Кохын ([i]уезд[/i])';
    expect(russianGlosses('gāoxìng', body, [['gāo xìng', ['happy']]])).toEqual([
      ['gāo xìng', ['радоваться']],
    ]);
  });

  it('cuts a long sense between synonyms, not inside parentheses', () => {
    const long = `${'слово, '.repeat(18)}конец (один, два, три, четыре)`;
    const [[, senses]] = russianGlosses('cí', `[m1]${long}[/m]`, [['cí', ['word']]]) as [
      [string, string[]],
    ];
    expect(senses[0]!.length).toBeLessThanOrEqual(140);
    expect(senses[0]).toMatch(/(слово|конец)$/);
  });

  it('reads the hand-written list, which wins over the dictionary', () => {
    expect(parseBasics('中|zhōng: середина / в|zhòng: попасть\n').get('中')).toEqual([
      ['zhōng', ['середина', 'в']],
      ['zhòng', ['попасть']],
    ]);
    const shard = JSON.parse(
      readFileSync(new URL(`glosses-ru/${glossShard('就')}.json`, data), 'utf8'),
    ) as GlossShard;
    expect(shard['就']![0]![1][0]).toBe('сразу, тут же');
  });
});

describe('recordings', () => {
  const recordings = parseRecordings('chang2\nzhang3\n高兴\n东西 dōng xi\n');

  it('finds a character by its reading', () => {
    expect(recordingOf(recordings, '长', 'cháng')).toBe('syllables/chang2.mp3');
    expect(recordingOf(recordings, '长', 'zhǎng')).toBe('syllables/zhang3.mp3');
    expect(recordingOf(recordings, '了', 'le')).toBeNull();
    expect(numbered('lǜ')).toBe('lü4');
  });

  it('never plays one reading of a word for another', () => {
    expect(recordingOf(recordings, '高兴', 'gāo xìng')).toBe('words/9ad8-5174.mp3');
    expect(recordingOf(recordings, '东西', 'dōng xi')).toBe('words/4e1c-897f.mp3');
    expect(recordingOf(recordings, '东西', 'dōng xī')).toBeNull();
    expect(recordingOf(recordings, '没录', 'méi lù')).toBeNull();
  });
});
