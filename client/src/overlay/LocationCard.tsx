import { useMemo } from 'react';
import { StarDeckIcon } from './StarDeckIcon';
import { HudList } from './HudList';
import { catalog } from './catalog';
import { locationDetails, type MapTarget } from './starMap';
import type { MapOptions, OverlayContext } from './types';

type Props = {
  target: MapTarget;
  map: MapOptions;
  lang: OverlayContext['lang'];
  methods: Record<string, string>;
  preview: boolean;
};

export function LocationCard({ target, map, lang, methods, preview }: Props) {
  const t = (en: string, fr: string, de: string) => ({ en, fr, de })[lang];
  const { place, scope, givers, blueprints, resources, resourceRegion } = useMemo(
    () => locationDetails(target.key, lang, map.area, map.regional), [target.key, lang, map.area, map.regional]);
  const source = {
    pinned: t('Pinned', 'Épinglé', 'Angeheftet'),
    destination: t('Quantum target', 'Cible quantique', 'Quantenziel'),
    route: t('Route', 'Itinéraire', 'Route'),
    nearby: t('Here', 'Ici', 'Hier'),
  }[target.source];
  const offers = (map.missions && givers.length > 0) || (map.blueprints && blueprints.length > 0);
  const empty = !offers && (!map.resources || !resources.length);
  const unknown = t('Unknown giver', 'Donneur inconnu', 'Unbekannter Auftraggeber');
  const scopeLabel = (giver: typeof givers[number]) => giver.direct && giver.area
    ? t('Local + area', 'Local + zone', 'Lokal + Gebiet') : giver.direct
      ? t('Local', 'Local', 'Lokal') : t('Area', 'Zone', 'Gebiet');
  const mine = t('Mineable resources', 'Ressources à miner', 'Abbaubare Ressourcen');
  const methodNames = (item: typeof resources[number]) => item.methods.map(m => methods[m]).filter(Boolean).join(' / ');
  return <section className="quest-panel quest-location" aria-label="Star Map" data-hud-card="map">
    <header className="quest-row">
      <StarDeckIcon name="map" size={19} />
      Star Map
      <span className="quest-brand">{preview ? t('Preview', 'Aperçu', 'Vorschau') : source}</span>
    </header>
    <h2 className="quest-clamp">{place.name}</h2>
    {place.level && place.parent && <p className="quest-note">{catalog.places[place.parent].name}
      {place.guildHall && ' · Guild Hall'}</p>}
    {scope !== place && <p className="quest-note">
      {t('Regional data only', 'Données de la zone uniquement', 'Nur Regionsdaten')} · {scope.name}
    </p>}
    {empty ? <p className="quest-idle">{t('No data listed', 'Aucune donnée répertoriée', 'Keine Daten verzeichnet')}</p> : <>
      {map.missions && <HudList lines={map.lines} title={t('Mission givers', 'Donneurs de missions', 'Auftraggeber')}
        items={givers} searchText={giver => [giver.employer ?? unknown, ...giver.types, scopeLabel(giver)].join(' ')}>
        {giver => <li className="quest-row" key={giver.employer ?? ''}>
          <span className="quest-fit">
            {giver.employer ?? unknown}
            {giver.types.length > 0 && <span className="quest-muted"> · {giver.types.join(' / ')}</span>}
          </span>
          <span className="quest-tag">{scopeLabel(giver)}</span>
        </li>}
      </HudList>}
      {map.blueprints && <HudList lines={map.lines} title={t('Mission blueprints', 'Plans de missions', 'Auftragsbaupläne')}
        items={blueprints} searchText={name => name}>
        {name => <li className="quest-fit" key={name}>{name}</li>}
      </HudList>}
      {map.resources && <HudList lines={map.lines} items={resources} icon="mining"
        title={resourceRegion ? mine + ' · ' + resourceRegion : mine} searchText={item => item.name + ' ' + methodNames(item)}>
        {item => <li className="quest-row" key={item.name}>
          <span className="quest-fit">{item.name}</span>
          <span className="quest-tag">{methodNames(item)}</span>
        </li>}
      </HudList>}
      {offers && <p className="quest-muted quest-conditions">
        {t('Conditional offers · Rewards vary', 'Offres sous conditions · Récompenses variables',
          'Angebote unter Vorbehalt · Variable Belohnungen')}
      </p>}
    </>}
  </section>;
}
