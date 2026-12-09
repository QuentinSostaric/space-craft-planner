import { useI18n } from '../../i18n/I18nContext';

/**
 * Schematic previews of the signed-in account, drawn in the app's own tokens and
 * localised, instead of English screenshots that are unreadable at this size.
 */
export function AccountPreviewSchematic({ kind, label }: { kind: 'inventory' | 'organizations' | 'requests'; label: string }) {
  const { t } = useI18n();
  const text = { fill: 'var(--sc-text)', fontFamily: 'inherit' } as const;
  const muted = { fill: 'var(--sc-text-secondary)', fontFamily: 'inherit' } as const;
  return (
    <svg className="account-schematic" viewBox="0 0 480 300" role="img" aria-label={label}>
      <rect x="0.5" y="0.5" width="479" height="299" rx="8" fill="var(--sc-surface-1)" stroke="var(--sc-border-strong)" />
      <rect x="0.5" y="0.5" width="479" height="36" rx="8" fill="var(--sc-surface-2)" stroke="var(--sc-border)" />
      <circle cx="22" cy="18" r="8" fill="var(--sc-primary-soft)" stroke="var(--sc-primary)" />
      {kind === 'inventory' && (
        <g>
          <text x="40" y="23" fontSize="13" fontWeight="700" {...text}>{t('Inventory', 'Inventaire', 'Inventar')}</text>
          <text x="462" y="23" fontSize="11" textAnchor="end" {...muted}>{t('12 blueprints · 4 lots', '12 blueprints · 4 lots', '12 Blueprints · 4 Posten')}</text>
          {[0, 1, 2, 3, 4, 5].map((index) => {
            const x = 18 + (index % 3) * 150;
            const y = 52 + Math.floor(index / 3) * 118;
            return (
              <g key={index}>
                <rect x={x} y={y} width="140" height="106" rx="6" fill="var(--sc-surface-2)" stroke="var(--sc-border)" />
                <rect x={x} y={y} width="140" height="50" rx="6" fill="var(--sc-primary-soft)" opacity={0.5 + (index % 3) * 0.15} />
                <path d={`M${x + 58} ${y + 30} h24 l-6 -8 M${x + 82} ${y + 30} l-6 8`} stroke="var(--sc-primary)" strokeWidth="2" fill="none" strokeLinecap="round" />
                <rect x={x + 10} y={y + 62} width={86 - (index % 2) * 18} height="8" rx="4" fill="var(--sc-text-secondary)" opacity="0.7" />
                <rect x={x + 10} y={y + 78} width="56" height="6" rx="3" fill="var(--sc-text-disabled)" opacity="0.6" />
                <rect x={x + 108} y={y + 80} width="22" height="16" rx="4" fill={index % 2 ? 'var(--sc-surface-3)' : 'color-mix(in srgb, var(--sc-success) 25%, transparent)'} />
              </g>
            );
          })}
        </g>
      )}
      {kind === 'organizations' && (
        <g>
          <text x="40" y="23" fontSize="13" fontWeight="700" {...text}>{t('Organizations', 'Organisations', 'Organisationen')}</text>
          {[0, 1].map((index) => {
            const y = 54 + index * 120;
            return (
              <g key={index}>
                <rect x="18" y={y} width="444" height="106" rx="6" fill="var(--sc-surface-2)" stroke="var(--sc-border)" />
                <rect x="32" y={y + 16} width="40" height="40" rx="6" fill="var(--sc-primary-soft)" stroke="var(--sc-border-accent)" />
                <text x="52" y={y + 41} fontSize="13" fontWeight="700" textAnchor="middle" fill="var(--sc-primary)">{index ? 'RS' : 'TO'}</text>
                <rect x="86" y={y + 20} width={index ? 120 : 150} height="9" rx="4" fill="var(--sc-text-secondary)" opacity="0.75" />
                <rect x="86" y={y + 38} width="90" height="7" rx="3" fill="var(--sc-text-disabled)" opacity="0.6" />
                {[t('Share blueprints', 'Partager les blueprints', 'Blueprints teilen'), t('Share resources', 'Partager les ressources', 'Ressourcen teilen')].map((caption, toggle) => {
                  const on = toggle === 0 || index === 0;
                  return (
                    <g key={caption}>
                      <text x={32 + toggle * 216} y={y + 85} fontSize="11.5" {...muted}>{caption}</text>
                      <rect x={176 + toggle * 216} y={y + 74} width="30" height="16" rx="8" fill={on ? 'var(--sc-primary)' : 'var(--sc-surface-3)'} />
                      <circle cx={on ? 198 + toggle * 216 : 184 + toggle * 216} cy={y + 82} r="6" fill="var(--sc-surface-1)" />
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>
      )}
      {kind === 'requests' && (
        <g>
          <text x="40" y="23" fontSize="13" fontWeight="700" {...text}>{t('Craft requests', 'Demandes de craft', 'Craft-Anfragen')}</text>
          {[
            { status: t('New', 'Nouvelle', 'Neu'), tone: 'var(--sc-warning)' },
            { status: t('Accepted', 'Acceptée', 'Angenommen'), tone: 'var(--sc-primary)' },
            { status: t('Completed', 'Terminée', 'Erledigt'), tone: 'var(--sc-success)' },
          ].map((request, index) => {
            const y = 52 + index * 80;
            return (
              <g key={request.status}>
                <rect x="18" y={y} width="444" height="68" rx="6" fill="var(--sc-surface-2)" stroke="var(--sc-border)" />
                <rect x="32" y={y + 14} width="40" height="40" rx="6" fill="var(--sc-primary-soft)" />
                <path d={`M44 ${y + 34} h16 l-4 -5 M60 ${y + 34} l-4 5`} stroke="var(--sc-primary)" strokeWidth="2" fill="none" strokeLinecap="round" />
                <rect x="86" y={y + 18} width={140 - index * 20} height="9" rx="4" fill="var(--sc-text-secondary)" opacity="0.75" />
                <rect x="86" y={y + 36} width="96" height="7" rx="3" fill="var(--sc-text-disabled)" opacity="0.6" />
                <rect x="344" y={y + 22} width="104" height="24" rx="12" fill={`color-mix(in srgb, ${request.tone} 18%, transparent)`} />
                <circle cx="358" cy={y + 34} r="4" fill={request.tone} />
                <text x="370" y={y + 38} fontSize="11.5" fontWeight="600" fill={request.tone}>{request.status}</text>
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}
