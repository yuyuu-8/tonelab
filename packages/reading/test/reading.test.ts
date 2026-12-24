import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  analyze,
  coverage,
  GLOSS_SHARDS,
  glossShard,
  levelOf,
  parseLexicon,
  segment,
  type GlossShard,
} from '../src/index';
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
