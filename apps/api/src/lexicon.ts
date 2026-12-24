import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseLexicon, type Lexicon } from '@tonelab/reading';

export function loadLexicon(): Lexicon {
  const path = createRequire(import.meta.url).resolve('@tonelab/reading/lexicon.txt');
  return parseLexicon(readFileSync(path, 'utf8'));
}
