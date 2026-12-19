import { AppSelect } from '../components/ui/controls';
import { useI18n } from '../i18n/I18nContext';
import type { HudMonitor } from './types';

export function HudMonitorSelect({ monitor, monitors, onChange }: {
  monitor: string | null;
  monitors: HudMonitor[];
  onChange: (id: string | null) => void;
}) {
  const { t } = useI18n();
  const screen = t('Screen', 'Écran', 'Bildschirm');
  const label = t('HUD screen', 'Écran du HUD', 'HUD-Bildschirm');
  const missing = monitor !== null && !monitors.some(m => m.id === monitor);
  return <AppSelect<string | number>
    label={label + ' (' + monitors.length + ')'}
    value={monitor ?? 0}
    options={[
      { value: 0, label: t('Auto · Game window', 'Auto · Fenêtre de jeu', 'Auto · Spielfenster') },
      ...monitors.map((m, i) => ({
        value: m.id,
        label: [screen + ' ' + (i + 1), m.name, m.width + ' × ' + m.height,
          m.primary && t('Primary', 'Principal', 'Hauptbildschirm')].filter(Boolean).join(' · '),
      })),
      ...(missing ? [{
        value: monitor, disabled: true,
        label: t('Screen disconnected · Auto', 'Écran déconnecté · Auto', 'Bildschirm getrennt · Auto'),
      }] : []),
    ]}
    fieldSx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'auto minmax(0, 1fr)' },
      alignItems: 'center', gap: 1.5, pt: 0.5 }}
    partSx={{ panel: { maxWidth: 'calc(100vw - 3rem)' }, item: { fontSize: 13, whiteSpace: 'normal', overflowWrap: 'anywhere' } }}
    sx={{ fontSize: 13 }}
    onValueChange={value => onChange(typeof value === 'string' ? value : null)} />;
}
