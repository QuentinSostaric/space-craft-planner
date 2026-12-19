import { useMemo, useState } from 'react';
import { AppButton, AppCheckbox, AppSelect, AppTextField, AppToggleGroup } from '../components/ui/controls';
import { useI18n } from '../i18n/I18nContext';
import { Box } from '../ui/system';
import { catalog } from './catalog';
import { StarDeckLabel } from './StarDeckIcon';
import { locationDetails } from './starMap';
import type { MapOptions } from './types';

const sections = ['missions', 'blueprints', 'resources'] as const;
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[-_ ]+/g, ' ');

// Group only equivalent display records. A shared label alone does not imply
// the same parent, offers or mining data. The telemetry index stays untouched.
function pinChoices() {
  const labels = new Map<string, string[]>();
  for (const [key, { name, parent }] of Object.entries(catalog.places)) {
    const label = parent ? name + ' · ' + catalog.places[parent].name : name;
    const ids = labels.get(label) ?? [];
    ids.push(key);
    labels.set(label, ids);
  }
  return [...labels].flatMap(([base, ids]) => {
    const records = new Map<string, string[]>();
    for (const id of ids) {
      const signature = ids.length > 1 ? JSON.stringify(catalog.places[id]) : id;
      const group = records.get(signature) ?? [];
      group.push(id);
      records.set(signature, group);
    }
    const groups = [...records.values()];
    const regions = groups.map(([id]) => {
      const { parent } = catalog.places[id];
      const region = parent && catalog.places[parent].parent;
      return region && catalog.places[region].name;
    });
    return groups.map((keys, index) => {
      const key = keys[0];
      const region = regions[index];
      const qualifier = region && regions.filter(value => value === region).length === 1 ? region : key;
      const suffix = (groups.length > 1 ? ' · ' + qualifier : '') + (keys.length > 1 ? ' × ' + keys.length : '');
      const label = base + suffix;
      return { key, keys, label, suffix, query: normalize(label), name: normalize(catalog.places[key].name) };
    });
  }).sort((a, b) => a.label.localeCompare(b.label));
}

const locations = pinChoices();

type Props = {
  map: MapOptions;
  onChange: (value: MapOptions) => void;
};

export default function StarMapSettings({ map, onChange }: Props) {
  const { t, lang } = useI18n();
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(20);
  const query = normalize(search.trim());
  const matches = useMemo(() => !query ? [] : locations.filter(item => item.query.includes(query))
    .sort((a, b) => Number(b.name.startsWith(query)) - Number(a.name.startsWith(query))
      || Number(b.name === query) - Number(a.name === query)), [query]);
  const details = useMemo(() => map.pinned ? locationDetails(map.pinned, lang, map.area, map.regional) : null,
    [map.pinned, map.area, map.regional, lang]);
  // Resolve the original ID even if it is not the first member of its group.
  const pin = map.pinned;
  const suffix = pin && locations.find(item => item.keys.includes(pin))?.suffix;
  const names = {
    missions: t('Missions', 'Missions', 'Aufträge'),
    blueprints: t('Blueprints', 'Plans', 'Baupläne'),
    resources: t('Resources', 'Ressources', 'Ressourcen'),
  };
  const change = (patch: Partial<MapOptions>) => onChange({ ...map, ...patch });
  const count = sections.filter(id => map[id]).length;
  const lines = t('Visible rows per list', 'Lignes visibles par liste', 'Sichtbare Zeilen pro Liste');
  return <Box sx={{ display: 'grid', gap: 1.5, fontSize: 13, minWidth: 0 }}>
    <AppToggleGroup<MapOptions['mode']> value={map.mode} onValueChange={mode => change({ mode })}
      ariaLabel={t('Location card', 'Fiche du lieu', 'Ortskarte')}
      options={[
        { value: 'off', label: t('Off', 'Désactivée', 'Aus') },
        { value: 'target', label: t('Target', 'Cible', 'Ziel') },
        { value: 'nearby', label: t('Target or here', 'Cible ou ici', 'Ziel oder hier') },
      ]} />
    {map.mode !== 'off' && <>
      <Box sx={{ color: 'text.secondary', fontSize: 12 }}>
        {t('The game reports a quantum target during alignment and travel. Clicking on the map alone sends no target.',
          'La cible est transmise pendant l’alignement et le voyage quantiques. Un simple clic sur la carte ne suffit pas.',
          'Das Spiel meldet das Quantenziel beim Ausrichten und Reisen. Ein Klick auf der Karte allein reicht nicht.')}
      </Box>
      <AppCheckbox checked={map.route} onCheckedChange={route => change({ route })}
        label={<StarDeckLabel icon="navigate">{t('Also read new routes in Game.log when available',
          'Lire aussi les nouveaux itinéraires dans Game.log si disponibles',
          'Neue Routen aus Game.log lesen, sofern verfügbar')}</StarDeckLabel>} />
      {details ? <Box sx={{ bgcolor: 'action.hover', borderRadius: 1, px: 1.5, py: 1 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
          <strong>{details.place.name}{suffix}</strong>
          <AppButton size="sm" variant="ghost" onClick={() => change({ pinned: null })}>
            {t('Unpin', 'Détacher', 'Lösen')}
          </AppButton>
        </Box>
        {details.place !== details.scope && <Box>{t('Region', 'Zone', 'Region')} · {details.scope.name}</Box>}
        <Box sx={{ color: 'text.secondary', fontSize: 12 }}>
          {sections.map(id => names[id] + ' ' + details[id].length).join(' · ')}
        </Box>
        <LocationBrowser key={map.pinned} details={details} />
      </Box> : <Box sx={{ display: 'grid', gap: 0.5 }}>
        <AppTextField type="search" autoComplete="off" maxLength={80}
          label={t('Pin a location for this session', 'Épingler un lieu pour cette session', 'Ort für diese Sitzung anheften')}
          placeholder={t('Search for a place…', 'Rechercher un lieu…', 'Ort suchen…')}
          value={search} onValueChange={text => { setSearch(text); setLimit(20); }} />
        {query && !matches.length && <Box>{t('No matching location', 'Aucun lieu trouvé', 'Kein Ort gefunden')}</Box>}
        {matches.length > 0 && <Box key={query} role="region" aria-label={t('Matching locations', 'Lieux trouvés', 'Gefundene Orte')}
          onScroll={event => {
            const list = event.currentTarget;
            if (limit < matches.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 100) setLimit(limit + 20);
          }}
          sx={{ display: 'grid', gridAutoRows: 'max-content', gridTemplateColumns: 'minmax(0, 1fr)', maxHeight: 180, overflowY: 'auto', gap: 0.5 }}>
          {matches.slice(0, limit).map(({ key, label }) => <AppButton key={key} variant="ghost" size="sm" sx={{ justifyContent: 'flex-start',
              height: 'auto', minHeight: 32, whiteSpace: 'normal', textAlign: 'left', overflowWrap: 'anywhere' }}
            onClick={() => { setSearch(''); change({ pinned: key }); }}>{label}</AppButton>)}
        </Box>}
      </Box>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        {sections.map(id => <AppCheckbox key={id} label={id === 'resources' ? <StarDeckLabel icon="mining">{names[id]}</StarDeckLabel> : names[id]} checked={map[id]} disabled={map[id] && count === 1}
          onCheckedChange={checked => change({ [id]: checked })} />)}
      </Box>
      <AppSelect<number> label={lines} value={map.lines} options={[1, 2, 3, 4, 5, 6].map(n => ({ value: n, label: String(n) }))}
        helperText={t('Use mouse mode to scroll through longer lists.',
          'En mode souris, fais défiler les listes pour voir la suite.',
          'Im Mausmodus kannst du durch längere Listen scrollen.')}
        onValueChange={v => { if (v) change({ lines: v }); }} />
      {(map.missions || map.blueprints) && <AppCheckbox checked={map.regional} onCheckedChange={regional => change({ regional })}
        label={t('Include regional missions and their blueprints', 'Inclure les missions de zone et leurs plans',
          'Regionale Aufträge und ihre Baupläne einbeziehen')} />}
      <AppCheckbox checked={map.area} onCheckedChange={area => change({ area })}
        label={t('Show the region if no local data is listed', 'Afficher la zone si le lieu n’a aucune donnée',
          'Region anzeigen, wenn Ortsdaten fehlen')} />
      <AppCheckbox checked={map.solo} onCheckedChange={solo => change({ solo })}
        label={t('Hide the quest while the location card is visible',
          'Masquer la quête quand la fiche du lieu est visible', 'Auftrag bei sichtbarer Ortskarte ausblenden')} />
    </>}
  </Box>;
}

// Full mission titles and rewards stay searchable in the editor.
function LocationBrowser({ details }: { details: ReturnType<typeof locationDetails> }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const query = normalize(filter.trim());
  const matches = useMemo(() => !open ? [] : details.missions.filter(m =>
    !query || normalize([m.title, m.employer, ...m.types, ...m.rewards].join(' ')).includes(query)),
  [details, open, query]);
  const resources = details.resources.filter(item => !query || normalize(item.name).includes(query));
  if (!details.missions.length && !details.resources.length) return null;
  return <Box sx={{ display: 'grid', gap: 1, mt: 1 }}>
    <AppButton size="sm" variant="secondary" ariaPressed={open} onClick={() => setOpen(!open)}>
      {open ? t('Hide details', 'Masquer le détail', 'Details ausblenden')
        : t('Browse rewards and resources', 'Voir les récompenses et ressources', 'Belohnungen und Ressourcen ansehen')}
    </AppButton>
    {open && <>
      <AppTextField type="search" autoComplete="off" maxLength={100}
        label={t('Filter location details', 'Filtrer les détails du lieu', 'Ortsdetails filtern')}
        placeholder={t('Mission, giver, blueprint or resource', 'Mission, donneur, plan ou ressource', 'Auftrag, Auftraggeber, Bauplan oder Ressource')}
        value={filter} onValueChange={setFilter} />
      <Box key={query} sx={{ maxHeight: 180, overflowY: 'auto', fontSize: 12, overflowWrap: 'anywhere' }}>
        {resources.length > 0 && <Box sx={{ pb: 0.75 }}>
          {details.resourceRegion && <strong>
            {t('Resources in', 'Ressources de la zone', 'Ressourcen in')} {details.resourceRegion} ·{' '}
          </strong>}
          {resources.map(item => item.name).join(' · ')}
        </Box>}
        {!matches.length && !resources.length && t('No results', 'Aucun résultat', 'Keine Treffer')}
        {matches.map(m => <Box key={JSON.stringify([m.title, m.employer])}
          sx={{ py: 0.75, borderTop: '1px solid', borderColor: 'divider' }}>
          <strong>{m.title.replaceAll('_', ' ')}</strong>
          <Box sx={{ color: 'text.secondary' }}>{[m.employer, ...m.types, m.direct
            ? t('Local', 'Local', 'Lokal') : t('Area', 'Zone', 'Gebiet')].filter(Boolean).join(' · ')}</Box>
          {m.rewards.size > 0 && <Box>{[...m.rewards].map((name, i) => <span key={name}>
            {i > 0 && ' · '}{query && normalize(name).includes(query) ? <strong>{name}</strong> : name}
          </span>)}</Box>}
        </Box>)}
      </Box>
    </>}
  </Box>;
}
