import { useCountUp } from '../../../hooks/useCountUp';
import { useI18n } from '../../../i18n/I18nContext';

export interface HeaderStat {
  value: number;
  label: string;
}

function Stat({ value, label }: HeaderStat) {
  const { lang } = useI18n();
  const shown = useCountUp(value);
  const format = (count: number) => count.toLocaleString(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-US');
  return (
    <div className="header-stat">
      <dt>{label}</dt>
      <dd>
        <span aria-hidden="true">{format(shown)}</span>
        <span className="if-visually-hidden">{format(value)}</span>
      </dd>
    </div>
  );
}

/** Summary numbers at the right of a page title: big mono value, quiet label. */
export function HeaderStats({ items, label }: { items: HeaderStat[]; label: string }) {
  return (
    <dl className="header-stats" aria-label={label}>
      {items.map((item) => <Stat key={item.label} {...item} />)}
    </dl>
  );
}
