import type { Token } from '@tonelab/reading';

/** The sentence a word was met in, cut at the word. */
export interface WordContext {
  before: string;
  after: string;
}

const SENTENCE_END = /[。！？!?…\n]/;
const MAX_SIDE = 60;

export function contextOf(tokens: Token[], index: number): WordContext {
  let before = '';
  for (let i = index - 1; i >= 0 && before.length < MAX_SIDE; i--) {
    const { text, level } = tokens[i]!;
    if (!level && SENTENCE_END.test(text)) {
      before = text.split(SENTENCE_END).at(-1)! + before;
      break;
    }
    before = text + before;
  }
  let after = '';
  for (let i = index + 1; i < tokens.length && after.length < MAX_SIDE; i++) {
    const { text, level } = tokens[i]!;
    const end = level ? -1 : text.search(SENTENCE_END);
    if (end >= 0) {
      after += text.slice(0, end + 1);
      break;
    }
    after += text;
  }
  return { before: before.trimStart(), after: after.trimEnd() };
}
