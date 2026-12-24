import { isAbove, type HskLevel, type Token, type WordLevel } from '@tonelab/reading';
import { memo } from 'react';

/** Style bucket: the HSK level, `x` for words beyond the lists, `n` for names. */
export function bucketOf(level: WordLevel): string {
  if (level.kind === 'name') return 'n';
  return level.kind === 'unlisted' ? 'x' : String(level.level);
}

/** Punctuation that must not start a line. */
const CLOSING = /^[，。、；：？！）》」』”’…,.;:?!)]+/;

/** Memoized: opening a word must not render a few thousand others again. */
export const AnnotatedText = memo(function AnnotatedText({
  tokens,
  target,
  onPick,
}: {
  tokens: Token[];
  target: HskLevel;
  onPick: (token: Token) => void;
}) {
  // Browsers may break a line between a button and the text after it, so a word holds on to it.
  const closingAfter = (i: number) => {
    const next = tokens[i + 1];
    return next && !next.level ? (CLOSING.exec(next.text)?.[0] ?? '') : '';
  };
  return (
    <div className="annotated" lang="zh-Hans" data-testid="annotated">
      {tokens.map((token, i) => {
        if (!token.level) return i > 0 ? token.text.slice(closingAfter(i - 1).length) : token.text;
        return (
          <span key={i} className="token-group">
            <button
              className={isAbove(token.level, target) ? 'token above' : 'token'}
              data-level={bucketOf(token.level)}
              onClick={() => onPick(token)}
            >
              {token.text}
            </button>
            {closingAfter(i)}
          </span>
        );
      })}
    </div>
  );
});
