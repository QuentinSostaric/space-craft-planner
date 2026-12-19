import { useState } from 'react';
import { AppButton, AppTextField } from '../../components/ui/controls';
import { ResourceIcon, RESOURCE_HUE } from '../../components/ui/ResourceIcon';
import { useI18n, type Lang } from '../../i18n/I18nContext';
import { SearchIcon } from '../../ui/icons';
import { StarDeckIcon } from '../StarDeckIcon';
import type { PlannerProps } from './protocol';

export type AddProps = PlannerProps & { cancel: () => void; added: (follow: boolean) => void };

export function ResourceGlyph({ name }: { name: string }) {
  const key = name.toLowerCase().replace(/^aluminium$/, 'aluminum');
  return key !== 'carbon' && Object.hasOwn(RESOURCE_HUE, key)
    ? <ResourceIcon name={key} size={20} /> : <StarDeckIcon name="cargo" size={18} />;
}

export function formatted(value: number, unit: 'scu' | 'count', lang: Lang) {
  const text = numberText(value, unit === 'scu', lang);
  return unit === 'scu' ? text + ' SCU' : '× ' + text;
}

function numberText(value: number, decimal: boolean, lang: Lang) {
  return value.toLocaleString(lang, { useGrouping: false, minimumFractionDigits: decimal ? 2 : 0, maximumFractionDigits: 6 });
}

// Keep a local draft so that entering a decimal separator doesn't send an
// intermediate zero to the app. A click on a step button commits on blur first.
export function Stepper({ label, value, min, max, decimal = false, change, disabled }: {
  label: string; value: number; min: number; max: number; decimal?: boolean; disabled?: boolean;
  change: (value: number) => void;
}) {
  const { t, lang } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const step = decimal ? 0.01 : 1;
  function commit(next: number) {
    const clamped = Math.max(min, Math.min(max, decimal ? Number(next.toFixed(6)) : Math.round(next)));
    if (clamped !== value && Number.isFinite(clamped)) change(clamped);
  }
  return <div className="planner-stepper">
    <AppButton size="sm" disabled={disabled || value <= min} onClick={() => commit(value - step)}
      ariaLabel={t('Decrease', 'Réduire', 'Verringern') + ' · ' + label}>−</AppButton>
    <AppTextField ariaLabel={label} autoComplete="off" disabled={disabled} inputMode={decimal ? 'decimal' : 'numeric'}
      value={draft ?? numberText(value, decimal, lang)} onFocus={e => e.currentTarget.select()}
      onValueChange={text => {
        if ((decimal ? /^\d{0,9}([,.]\d{0,6})?$/ : /^\d{0,9}$/).test(text)) setDraft(text);
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          commit(Number(event.currentTarget.value.replace(',', '.')) + (event.key === 'ArrowUp' ? step : -step));
          setDraft(null);
        }
      }}
      onBlur={() => {
        if (draft) commit(Number(draft.replace(',', '.')));
        setDraft(null);
      }} fieldSx={{ width: Math.max(decimal ? 48 : 34, numberText(value, decimal, lang).length * 8 + 8) }} />
    <AppButton size="sm" disabled={disabled || value >= max} onClick={() => commit(value + step)}
      ariaLabel={t('Increase', 'Augmenter', 'Erhöhen') + ' · ' + label}>+</AppButton>
  </div>;
}

export function FormActions({ cancel, confirm, label, disabled }: {
  cancel: () => void; confirm: () => void; label: string; disabled?: boolean;
}) {
  const { t } = useI18n();
  return <div className="planner-between planner-actions">
    <AppButton onClick={cancel}>{t('Cancel', 'Annuler', 'Abbrechen')}</AppButton>
    <AppButton variant="primary" disabled={disabled} onClick={confirm}>{label}</AppButton>
  </div>;
}

export function RemoveButton({ name, remove }: { name: string; remove: () => void }) {
  const { t } = useI18n();
  const [confirm, setConfirm] = useState(false);
  return confirm ? <div className="planner-between planner-confirm">
    <strong>{t('Remove ' + name + '?', 'Retirer ' + name + ' ?', name + ' entfernen?')}</strong>
    <AppButton size="sm" onClick={() => setConfirm(false)}>{t('Cancel', 'Annuler', 'Abbrechen')}</AppButton>
    <AppButton size="sm" variant="danger" onClick={() => { setConfirm(false); remove(); }}>
      {t('Confirm', 'Confirmer', 'Bestätigen')}
    </AppButton>
  </div> : <AppButton size="sm" variant="ghost" className="planner-link"
    ariaLabel={t('Remove', 'Retirer', 'Entfernen') + ' ' + name} onClick={() => setConfirm(true)}>
    {t('Remove', 'Retirer', 'Entfernen')}
  </AppButton>;
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s_-]+/g, '');

export function CatalogSearch({ label, options, selected, choose }: {
  label: string; options: { id: string; name: string; extra?: string }[];
  selected: string | null; choose: (id: string | null) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(12);
  const needle = normalize(query);
  const current = options.find(o => o.id === selected);
  const matches = current ? [] : options.filter(o => !needle || normalize(o.name + ' ' + (o.extra ?? '')).includes(needle));
  return <div className="planner-search">
    <SearchIcon sx={{ position: 'absolute', top: 11, left: 10, pointerEvents: 'none', fontSize: 14, color: 'text.secondary' }} />
    <AppTextField type="search" autoFocus autoComplete="off" maxLength={96} ariaLabel={label} placeholder={label}
      sx={{ pl: 4, fontSize: 14 }}
      value={current?.name ?? query} onFocus={e => e.currentTarget.select()}
      onValueChange={value => { setQuery(value); setLimit(12); choose(null); }}
      onKeyDown={event => { if (event.key === 'Enter' && matches.length) choose(matches[0].id); }} />
    {!current && <div key={needle} className="planner-results" role="region" aria-label={label} onScroll={event => {
      const list = event.currentTarget;
      if (limit < matches.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 100) setLimit(limit + 12);
    }}>
      {!matches.length && <span className="planner-meta">{t('No results', 'Aucun résultat', 'Keine Treffer')}</span>}
      {matches.slice(0, limit).map(item => <AppButton size="sm" key={item.id} variant="ghost" onClick={() => choose(item.id)}>
        <span>{item.name}{item.extra && <small className="planner-meta"> · {item.extra}</small>}</span>
      </AppButton>)}
    </div>}
  </div>;
}
