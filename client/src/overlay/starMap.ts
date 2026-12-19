import { catalog } from './catalog';
import type { MapOptions, OverlayContext, OverlayFrame } from './types';

export function placeKey(id: string) {
  const key = id.trim().toLowerCase().replace(/^starmapobject\./, '').replace(/^\{(.+)\}$/, '$1');
  if (Object.hasOwn(catalog.places, key)) return key;
  return Object.hasOwn(catalog.placeIds, key) ? catalog.placeIds[key] : null;
}

// A moon and its parent planet have distinct mining tables. Stop at the
// first body even when it has no resources of its own.
const body = /^(?:(?:stanton|pyro|nyx)\d+[a-z]?|delamar)$/;

export function resourceArea(start: string): string {
  const seen = new Set<string>();
  for (let key: string | null = start; key && !seen.has(key); key = catalog.places[key].parent) {
    seen.add(key);
    if (Object.keys(catalog.places[key].resources).length) return key;
    if (body.test(key)) break;
  }
  return start;
}

// Keep duplicate aliases ambiguous. Exact instance IDs always win.
function alias(value: string) {
  return value.toLowerCase().replace(/[’‘]/g, "'").replace(/[\s_-]+/g, '');
}

const aliases = new Map<string, string | null>();
for (const [id, place] of Object.entries(catalog.places)) {
  const key = alias(place.name);
  aliases.set(key, aliases.has(key) ? null : id);
}

function routeKey(id: string) {
  const exact = placeKey(id);
  if (exact) return exact;
  const name = id.toLowerCase().replace(/^loc_/, '').replace(/_loc$/, '');
  const station = /^rr_s([1-4])_l([1-5])$/.exec(name);
  if (station) {
    const body = ['', 'hur', 'cru', 'arc', 'mic'][Number(station[1])];
    return placeKey('rr_' + body + '_l' + station[2]);
  }
  return placeKey(name) ?? aliases.get(alias(name)) ?? null;
}

// Generated sites share navigation records. Only a unique generated site can
// refine a transient or unrecognized ID. Never override known StarMap IDs.
function observedPlace(place: { id: string; name: string }) {
  const exact = placeKey(place.id);
  if (exact) return exact;
  const named = aliases.get(alias(place.name));
  return named && catalog.places[named].level ? named : exact;
}

export type MapTarget = { key: string; source: 'pinned' | 'destination' | 'route' | 'nearby' };

export function mapTarget(frame: OverlayFrame, map: MapOptions): MapTarget | null {
  if (map.mode === 'off') return null;
  if (map.pinned || frame.destination) {
    const key = map.pinned ? placeKey(map.pinned) : observedPlace(frame.destination!);
    return key ? { key, source: map.pinned ? 'pinned' : 'destination' } : null;
  }
  if (map.route && frame.routeId) {
    const key = routeKey(frame.routeId);
    // Unknown or ambiguous destinations never become a card for the player.
    return key ? { key, source: 'route' } : null;
  }
  if (map.mode === 'nearby') {
    for (let i = frame.locations.length - 1; i >= 0; i--) {
      const key = observedPlace(frame.locations[i]);
      if (key) return { key, source: 'nearby' };
    }
  }
  return null;
}

type Mission = { title: string; employer: string | null; direct: boolean; rewards: Set<string>; types: Set<string> };
type Giver = { employer: string | null; direct: boolean; area: boolean; types: Set<string> };

// Only known, player-facing MissionType records have a label. Hauling ranges
// collapse into one category so a giver still occupies a single HUD line.
const typeLabels: Record<string, [string, string, string]> = {
  Mercenary: ['Mercenary', 'Mercenariat', 'Söldner'],
  Collection: ['Collection', 'Collecte', 'Sammeln'],
  Delivery: ['Delivery', 'Livraison', 'Lieferung'],
  Hauling: ['Hauling', 'Fret', 'Fracht'],
  Investigation: ['Investigation', 'Enquête', 'Ermittlung'],
  Maintenance: ['Maintenance', 'Entretien', 'Wartung'],
  BountyHunter: ['Bounties', 'Primes', 'Kopfgeld'],
  Search: ['Search', 'Recherche', 'Suche'],
  Salvage: ['Salvage', 'Récupération', 'Bergung'],
  Priority: ['Priority', 'Priorité', 'Priorität'],
  Refueling: ['Refueling', 'Ravitaillement', 'Betankung'],
};

function missionLabel(type: string | undefined, lang: OverlayContext['lang']) {
  if (!type) return null;
  const key = type.replace(/^Hauling_(Solar|Interstellar|Planetary|Local)$/, 'Hauling');
  return Object.hasOwn(typeLabels, key) ? typeLabels[key][{ en: 0, fr: 1, de: 2 }[lang]] : null;
}

// Keep mission variants together without counting a blueprint once per pool.
// Never use the tracked mission, player needs or a parent as an offer at a POI.
export function locationDetails(key: string, lang: OverlayContext['lang'], area: boolean, regional = true) {
  const place = catalog.places[key];
  let scope = place;
  if (area && !place.offers.length && !Object.keys(place.resources).length) {
    for (let parent = place.parent; parent; parent = catalog.places[parent].parent) {
      const region = catalog.places[parent];
      if (region.offers.length || Object.keys(region.resources).length) {
        scope = region;
        break;
      }
    }
  }
  // A direct offer at a parent belongs to the area, never to the child
  // currently displayed. The local-only setting must exclude it entirely.
  const direct = new Set(place.directOffers);
  const variants = new Map<string, Mission>();
  const byGiver = new Map<string | null, Giver>();
  for (const id of regional ? scope.offers : place.directOffers) {
    const contract = catalog.contracts[id];
    if (!contract?.title) continue;
    const { title, employer } = contract;
    const type = missionLabel(contract.missionType, lang);
    const giver = byGiver.get(employer) ?? { employer, direct: false, area: false, types: new Set<string>() };
    if (type) giver.types.add(type);
    if (direct.has(id)) giver.direct = true;
    else giver.area = true;
    byGiver.set(employer, giver);

    const group = JSON.stringify([title, employer]);
    const mission = variants.get(group) ?? { title, employer, direct: false, rewards: new Set<string>(), types: new Set<string>() };
    if (type) mission.types.add(type);
    mission.direct ||= direct.has(id);
    for (const pool of contract.pools) {
      for (const name of catalog.pools[pool.id] ?? []) mission.rewards.add(name);
    }
    variants.set(group, mission);
  }
  const compare = new Intl.Collator(lang, { numeric: true }).compare;
  const givers = [...byGiver.values()].map(giver => ({ ...giver, types: [...giver.types].sort(compare) }))
    .sort((a, b) => Number(b.direct) - Number(a.direct) || Number(!a.employer) - Number(!b.employer)
      || compare(a.employer ?? '', b.employer ?? ''));
  const missions = [...variants.values()].sort((a, b) => Number(b.direct) - Number(a.direct)
    || Number(a.title.includes('…')) - Number(b.title.includes('…'))
    || Number(b.rewards.size > 0) - Number(a.rewards.size > 0)
    || compare(a.title, b.title) || compare(a.employer ?? '', b.employer ?? ''));
  const localPlans = new Set(missions.filter(m => m.direct).flatMap(m => [...m.rewards]));
  const blueprints = [...new Set(missions.flatMap(m => [...m.rewards]))].sort((a, b) =>
    Number(localPlans.has(b)) - Number(localPlans.has(a)) || compare(a, b));
  // Some POIs have local contracts, while their mining data describes
  // the surrounding body. Do not lose one dataset or conflate the scopes.
  const mining = area ? catalog.places[resourceArea(key)] : place;
  const resources = Object.entries(mining.resources).map(([id, methods]) => ({
    name: catalog.resources[id]?.[lang] || catalog.resources[id]?.en || id, methods,
  })).sort((a, b) => compare(a.name, b.name));
  const resourceRegion = resources.length && mining !== scope ? mining.name : null;
  return { place, scope, missions, givers, blueprints, resources, resourceRegion };
}
