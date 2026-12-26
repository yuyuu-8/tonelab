import type { Gloss } from '@tonelab/reading';
import { useTranslation } from 'react-i18next';
import { PronounceButton } from '../audio/PronounceButton';

export function Glosses({ word, glosses }: { word: string; glosses: Gloss[] }) {
  const { t } = useTranslation();
  if (!glosses.length) return <p>{t('reading.noGloss')}</p>;
  return (
    <dl className="glosses">
      {glosses.map(([pinyin, meanings]) => (
        <div key={pinyin}>
          <dt>
            {pinyin} <PronounceButton word={word} pinyin={pinyin} single={glosses.length === 1} />
          </dt>
          {/* A list of its own: one Russian sense already has commas and semicolons inside. */}
          <dd lang={/[а-яё]/i.test(meanings.join()) ? 'ru' : 'en'}>
            {meanings.length > 1 ? (
              <ol>
                {meanings.map((meaning) => (
                  <li key={meaning}>{meaning}</li>
                ))}
              </ol>
            ) : (
              meanings[0]
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
