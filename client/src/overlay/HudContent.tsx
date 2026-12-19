import { AppButton, AppCheckbox, AppSelect } from '../components/ui/controls';
import { useI18n } from '../i18n/I18nContext';
import { Box } from '../ui/system';
import { StarDeckLabel } from './StarDeckIcon';
import type { OverlayOptions } from './types';

const sections = ['mission', 'reputation', 'blueprints', 'questResources'] as const;
type Section = typeof sections[number];

export function HudContent({ options, onChange }: {
  options: OverlayOptions;
  onChange: (value: OverlayOptions) => void;
}) {
  const { t } = useI18n();
  const names: Record<Section, string> = {
    mission: t('Contract and objectives', 'Contrat et objectifs', 'Auftrag und Ziele'),
    reputation: t('Reputation', 'Réputation', 'Ruf'),
    blueprints: t('Possible blueprints', 'Plans possibles', 'Mögliche Baupläne'),
    questResources: t('Resources at the objective', 'Ressources sur le lieu de quête', 'Ressourcen am Auftragsziel'),
  };
  const presets = [
    { id: 'all', label: t('Everything', 'Tout', 'Alles') },
    { id: 'blueprints', label: t('Blueprints only', 'Plans seuls', 'Nur Baupläne') },
    { id: 'questResources', label: t('Resources only', 'Ressources seules', 'Nur Ressourcen') },
  ] as const;
  const count = sections.filter(id => options[id]).length;
  const lengths = Array.from({ length: 12 }, (_, i) => ({
    value: i + 1,
    label: i === 0 ? t('1 row', '1 ligne', '1 Zeile') : (i + 1) + t(' rows', ' lignes', ' Zeilen'),
  }));
  return <Box sx={{ display: 'grid', gap: 1.5 }}>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
      {presets.map(({ id, label }) => {
        const selected = id === 'all' ? count === sections.length : count === 1 && options[id];
        return <AppButton key={id} size="sm" variant={selected ? 'primary' : 'secondary'} ariaPressed={selected}
          sx={{ fontSize: 12, minHeight: 30, px: 1 }}
          onClick={() => onChange({ ...options, mission: id === 'all', reputation: id === 'all',
            blueprints: id !== 'questResources', questResources: id !== 'blueprints' })}>{label}</AppButton>;
      })}
    </Box>
    <Box>
      {sections.map(id => {
        const limit = id === 'blueprints' ? 'blueprintLimit' : id === 'questResources' ? 'materialLimit' : null;
        return <Box key={id} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: 1, minHeight: 48, borderBottom: '1px solid', borderColor: 'divider' }}>
          <AppCheckbox label={id === 'questResources' ? <StarDeckLabel icon="mining">{names[id]}</StarDeckLabel> : names[id]}
            checked={options[id]} disabled={count === 1 && options[id]}
            onCheckedChange={value => onChange({ ...options, [id]: value })} />
          {limit && <AppSelect<number> value={options[limit]} options={lengths} disabled={!options[id]}
            ariaLabel={names[id] + ' · ' + t('Visible rows', 'Lignes visibles', 'Sichtbare Zeilen')}
            fieldSx={{ width: 118, flexShrink: 0 }} sx={{ fontSize: 13 }}
            onValueChange={value => { if (value !== null) onChange({ ...options, [limit]: value }); }} />}
        </Box>;
      })}
    </Box>
    <Box sx={{ fontSize: 12, lineHeight: 1.5, color: 'text.secondary' }}>
      {t('The row count sets the height of each list. Use mouse mode to scroll through the rest.',
        'Le nombre de lignes règle la hauteur de chaque liste. En mode souris, fais défiler la liste pour voir la suite.',
        'Die Zeilenzahl bestimmt die Höhe jeder Liste. Im Mausmodus kannst du durch die übrigen Einträge scrollen.')}
    </Box>
  </Box>;
}
