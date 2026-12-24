import { describe, expect, it } from 'vitest';
import { spokenTones, type WordTone } from '../src/index.js';

const say = (hanzi: string, tones: string, keepYi = false) =>
  spokenTones(
    [...hanzi].map((h, i) => ({ hanzi: h, tone: Number(tones[i]) as WordTone })),
    { keepYi },
  ).join('');

describe('spokenTones', () => {
  it.each([
    ['你好', '33', '23'],
    ['老板好', '333', '223'],
    ['老师', '31', '31'],
    ['我们', '35', '35'],
  ])('third tones: %s %s -> %s', (hanzi, dictionary, spoken) => {
    expect(say(hanzi, dictionary)).toBe(spoken);
  });

  it.each([
    ['不错', '44', '24'],
    ['不好', '43', '43'],
    ['不能', '42', '42'],
    ['好不好', '343', '353'],
    ['不', '4', '4'],
  ])('不: %s %s -> %s', (hanzi, dictionary, spoken) => {
    expect(say(hanzi, dictionary)).toBe(spoken);
  });

  it.each([
    ['一样', '14', '24'],
    ['一起', '13', '43'],
    ['一天', '11', '41'],
    ['一个', '15', '25'],
    ['统一', '31', '31'],
    ['看一看', '414', '454'],
  ])('一: %s %s -> %s', (hanzi, dictionary, spoken) => {
    expect(say(hanzi, dictionary)).toBe(spoken);
  });

  it('keeps 一 in dates and ordinals', () => {
    expect(say('一月', '14', true)).toBe('14');
  });
});
