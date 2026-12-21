import { useTranslation } from 'react-i18next';

export function Placeholder({ textKey }: { textKey: string }) {
  const { t } = useTranslation();
  return <p className="muted placeholder">{t(textKey)}</p>;
}
