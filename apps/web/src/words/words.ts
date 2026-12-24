import { spokenTones, type WordTone } from '@tonelab/pitch';

export interface PracticeWord {
  hanzi: string;
  /** Dictionary pinyin, one entry per syllable. */
  pinyin: readonly string[];
  /** Dictionary tones, one digit per syllable. */
  tones: string;
  en: string;
  ru: string;
  /** Native recording in /audio (audio-cmn, CC BY-SA 4.0). */
  audio: string;
}

const word = (
  hanzi: string,
  pinyin: string,
  tones: string,
  en: string,
  ru: string,
  audio: string,
): PracticeWord => ({ hanzi, pinyin: pinyin.split(' '), tones, en, ru, audio });

/**
 * Every pair of tones once, then neutral endings and 不/一. Second syllables start with a
 * consonant that interrupts the voice, so the syllables can be told apart reliably.
 */
export const WORDS: readonly PracticeWord[] = [
  word('今天', 'jīn tiān', '11', 'today', 'сегодня', 'jin1tian1'),
  word('安全', 'ān quán', '12', 'safe', 'безопасный', 'an1quan2'),
  word('身体', 'shēn tǐ', '13', 'body, health', 'тело, здоровье', 'shen1ti3'),
  word('高兴', 'gāo xìng', '14', 'glad', 'рад', 'gao1xing4'),
  word('昨天', 'zuó tiān', '21', 'yesterday', 'вчера', 'zuo2tian1'),
  word('同学', 'tóng xué', '22', 'classmate', 'одноклассник', 'tong2xue2'),
  word('词典', 'cí diǎn', '23', 'dictionary', 'словарь', 'ci2dian3'),
  word('学校', 'xué xiào', '24', 'school', 'школа', 'xue2xiao4'),
  word('老师', 'lǎo shī', '31', 'teacher', 'учитель', 'lao3shi1'),
  word('以前', 'yǐ qián', '32', 'before', 'раньше', 'yi3qian2'),
  word('水果', 'shuǐ guǒ', '33', 'fruit', 'фрукты', 'shui3guo3'),
  word('考试', 'kǎo shì', '34', 'exam', 'экзамен', 'kao3shi4'),
  word('大家', 'dà jiā', '41', 'everyone', 'все', 'da4jia1'),
  word('问题', 'wèn tí', '42', 'question', 'вопрос', 'wen4ti2'),
  word('历史', 'lì shǐ', '43', 'history', 'история', 'li4shi3'),
  word('再见', 'zài jiàn', '44', 'goodbye', 'до свидания', 'zai4jian4'),
  word('桌子', 'zhuō zi', '15', 'table', 'стол', 'zhuo1zi5'),
  word('孩子', 'hái zi', '25', 'child', 'ребёнок', 'hai2zi5'),
  word('椅子', 'yǐ zi', '35', 'chair', 'стул', 'yi3zi5'),
  word('裤子', 'kù zi', '45', 'trousers', 'брюки', 'ku4zi5'),
  word('不错', 'bù cuò', '44', 'not bad', 'неплохо', 'bu2cuo4'),
  word('一起', 'yī qǐ', '13', 'together', 'вместе', 'yi4qi3'),
];

export const syllablesOf = ({ hanzi, tones }: PracticeWord) =>
  [...hanzi].map((h, i) => ({ hanzi: h, tone: Number(tones[i]) as WordTone }));

export const spokenOf = (w: PracticeWord): WordTone[] => spokenTones(syllablesOf(w));
