import { useCraft } from '../store/CraftContext';
import { useI18n } from '../i18n/I18nContext';
import { AppButton } from './ui/controls';
import { FONT_MONO } from '../theme';

/**
 * Persistent entry point to the comparison: it rises from the bottom once a
 * build is queued and stays until the list is emptied, on every page.
 */
export function ComparisonTray() {
  const { comparisonItems, comparisonOpen, openComparison, removeFromComparison, clearComparison } = useCraft();
  const { t } = useI18n();

  if (comparisonItems.length === 0 || comparisonOpen) return null;

  return (
    <section className="comparison-tray" aria-label={t('Comparison', 'Comparaison', 'Vergleich')}>
      <strong style={{ whiteSpace: 'nowrap' }}>{t('Compare', 'Comparer', 'Vergleichen')}</strong>
      {/* Re-keyed on the count so it pulses each time a build is added or removed. */}
      <span key={comparisonItems.length} className="sc-pulse" style={{ whiteSpace: 'nowrap', fontFamily: FONT_MONO, fontSize: 12, color: 'var(--sc-text-secondary)' }}>
        {comparisonItems.length}/4
      </span>
      <div className="comparison-tray-items">
        {comparisonItems.map((item) => (
          <span key={item.id} className="comparison-tray-chip">
            <i style={{ background: item.color }} aria-hidden="true" />
            {item.blueprintName}
            <button
              type="button"
              aria-label={t(`Remove ${item.blueprintName} from the comparison`, `Retirer ${item.blueprintName} de la comparaison`, `${item.blueprintName} aus dem Vergleich entfernen`)}
              onClick={() => removeFromComparison(item.id)}
            >
              <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </span>
        ))}
      </div>
      <AppButton variant="ghost" size="sm" onClick={clearComparison}>
        {t('Clear', 'Vider', 'Leeren')}
      </AppButton>
      <AppButton variant="primary" size="sm" onClick={openComparison}>
        {comparisonItems.length >= 2
          ? t('Compare', 'Comparer', 'Vergleichen')
          : t('View', 'Afficher', 'Anzeigen')}
      </AppButton>
    </section>
  );
}
