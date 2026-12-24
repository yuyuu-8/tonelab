import type { Gloss } from '@tonelab/reading';
import { useTranslation } from 'react-i18next';

export function Glosses({ glosses }: { glosses: Gloss[] }) {
  const { t } = useTranslation();
  if (!glosses.length) return <p>{t('reading.noGloss')}</p>;
  return (
    <dl className="glosses">
      {glosses.map(([pinyin, meanings]) => (
        <div key={pinyin}>
          <dt>{pinyin}</dt>
          <dd lang="en">{meanings.join('; ')}</dd>
        </div>
      ))}
    </dl>
  );
}
