import {
  glossShard,
  parseLexicon,
  type Gloss,
  type GlossLanguage,
  type GlossShard,
  type Lexicon,
} from '@tonelab/reading';
import lexiconUrl from '@tonelab/reading/lexicon.txt?url';

const DATA = '../../../../packages/reading/data';
const shardUrls = import.meta.glob<string>('../../../../packages/reading/data/glosses*/*.json', {
  query: '?url',
  import: 'default',
  eager: true,
});

async function load(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

/** Shares one download between callers, but lets a failed one be tried again. */
function once<T>(cache: Map<string, Promise<T>>, key: string, run: () => Promise<T>): Promise<T> {
  let promise = cache.get(key);
  if (!promise) {
    promise = run();
    cache.set(key, promise);
    promise.catch(() => cache.delete(key));
  }
  return promise;
}

const lexicons = new Map<string, Promise<Lexicon>>();
const shards = new Map<string, Promise<GlossShard>>();

export function loadLexicon(): Promise<Lexicon> {
  return once(lexicons, lexiconUrl, async () =>
    parseLexicon(await (await load(lexiconUrl)).text()),
  );
}

async function find(word: string, folder: string): Promise<Gloss[]> {
  const url = shardUrls[`${DATA}/${folder}/${glossShard(word)}.json`]!;
  const shard = await once(shards, url, async () => (await (await load(url)).json()) as GlossShard);
  return Object.hasOwn(shard, word) ? shard[word]! : [];
}

/** English where there is no Russian; empty for characters the dictionary does not have. */
export async function lookUp(word: string, language: GlossLanguage): Promise<Gloss[]> {
  const russian = language === 'ru' ? await find(word, 'glosses-ru') : [];
  return russian.length ? russian : find(word, 'glosses');
}
