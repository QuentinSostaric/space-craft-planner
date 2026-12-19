import { describe, expect, it } from 'vitest';
import { catalog } from './catalog';
import { resolveOverlay } from './model';
import { DEFAULT_MAP } from './preferences';
import { questPlaces, resourceZone } from './questPlaces';
import { locationDetails, mapTarget } from './starMap';
import type { OverlayContext, OverlayFrame } from './types';

const version = { build: catalog.build.buildNumber, channel: catalog.build.channel };
const context: OverlayContext = { ...version, lang: 'fr' };
function frame(objective: string, ids = ['Stanton1', 'Stanton1_Lorville']): OverlayFrame {
  return {
    ...version, contract: {
      id: '5e4608e6-cf31-4f36-a82a-9e8540934e0b', title: 'Search on Yela', giver: 'Hurston Dynamics',
      objective, completed: 0, total: 3, remainingSeconds: null,
    },
    locations: ids.map(id => ({ id, name: 'Yela' })),
    destination: { id: 'Stanton1a', name: 'Arial' }, routeId: 'stanton1c',
  };
}

describe('tracked quest resource zones', () => {
  it('isolates quest resources from all current places, navigation, titles and givers', () => {
    const game = frame('Rejoignez Minlo Spire (Daymar)');
    const { plan } = resolveOverlay(game, context);
    expect(plan).toMatchObject({ key: 'stanton2b', name: 'Daymar', ambiguous: false, fromContract: false });
    expect(plan.resources).toContain('Silicium');
    expect(plan.resources).not.toContain('Aluminium');
    expect(resolveOverlay({ ...game, locations: [], destination: null, routeId: null }, context).plan)
      .toEqual(plan);
    expect(resolveOverlay(frame('Collect the samples'), context).plan)
      .toMatchObject({ key: null, resources: [] });
    expect(resolveOverlay({ ...game, contract: null }, context).plan)
      .toMatchObject({ key: null, resources: [] });
    expect(resolveOverlay({ ...game, build: null }, context).plan)
      .toMatchObject({ key: null, resources: [] });
  });

  it('keeps the most specific known current ID for Star Map, including GUIDs, and honors explicit targets', () => {
    const guid = Object.keys(catalog.placeIds).find(id => catalog.placeIds[id] === 'hospital_stanton1_lorville')!;
    const game = frame('Visit Daymar', ['StantonStar', '{' + guid.toUpperCase() + '}', 'unmapped']);
    const here = { ...game, destination: null, routeId: null };
    const map = { ...DEFAULT_MAP, mode: 'nearby' as const, pinned: null };
    expect(mapTarget(here, map)).toEqual({ key: 'hospital_stanton1_lorville', source: 'nearby' });
    expect(locationDetails('hospital_stanton1_lorville', 'fr', true).scope.name).toBe('Hurston');
    expect(mapTarget(game, map)).toEqual({ key: 'stanton1a', source: 'destination' });
    expect(mapTarget({ ...game, destination: null }, map)).toEqual({ key: 'stanton1c', source: 'route' });
    expect(mapTarget({ ...here, routeId: 'unmapped' }, map)).toBeNull();
    expect(mapTarget({ ...here, locations: [{ id: 'unknown', name: 'Daymar' }] }, map)).toBeNull();
    expect(mapTarget(here, { ...map, mode: 'target' })).toBeNull();
    expect(questPlaces('Travel to Orison', 'en')).toMatchObject({ key: 'stanton2_orison', resources: [] });
  });

  it('preserves local offers while explicitly attributing parent mining to its own region', () => {
    const here = locationDetails('prisonmine_stanton1b', 'fr', false);
    const area = locationDetails('prisonmine_stanton1b', 'fr', true);
    expect(here.resources).toEqual([]);
    expect(here.resourceRegion).toBeNull();
    expect(area.scope.name).toBe('Klescher Rehabilitation Facility');
    expect(area.givers).toEqual(here.givers);
    expect(area.missions.length).toBeGreaterThan(0);
    expect(area.resourceRegion).toBe('Aberdeen');
    expect(area.resources).toEqual(locationDetails('stanton1b', 'fr', false).resources);
    expect(locationDetails('rr_hur_l1', 'fr', true).resources).toEqual([]);
  });

  it('never promotes direct offers at the parent planet to local offers in a city', () => {
    const region = locationDetails('stanton1_lorville', 'fr', true);
    expect(region.scope.name).toBe('Hurston');
    expect(region.scope.directOffers.length).toBeGreaterThan(0);
    expect(region.missions.length).toBeGreaterThan(0);
    expect(region.missions.every(mission => !mission.direct)).toBe(true);
    expect(region.givers.every(giver => !giver.direct && giver.area)).toBe(true);
    const city = locationDetails('stanton1_lorville', 'fr', true, false);
    expect(city).toMatchObject({ givers: [], missions: [], blueprints: [], resources: region.resources });
  });

  it('keeps a contract area as a labelled fallback and never uses it to override conflicting objectives', () => {
    const area = 'stanton2_l1';
    expect(questPlaces('Complete delivery', 'en', area)).toMatchObject({ name: 'CRU L1', fromContract: true });
    expect(questPlaces('Defend Daymar', 'en', area)).toMatchObject({ name: 'Daymar', fromContract: false });
    expect(questPlaces('Daymar or Arial', 'en', area)).toMatchObject({ ambiguous: true, key: null });
    expect(questPlaces('Complete delivery', 'en', 'unknown').key).toBeNull();
  });

  it.each([
    ['en', 'Iron', 'Silicon'], ['fr', 'Fer', 'Silicium'], ['de', 'Eisen', 'Silizium'],
  ] as const)('uses the complete, sorted %s mining catalogue without duplicates', (lang, iron, silicon) => {
    const tech = questPlaces('Visit New Babbage', lang);
    const daymar = questPlaces('Fly to Daymar', lang);
    expect(tech.resources).toContain(iron);
    expect(daymar.resources).toContain(silicon);
    for (const zone of [tech, daymar]) {
      expect(new Set(zone.resources).size).toBe(zone.resources.length);
      expect(zone.resources).toEqual(Object.keys(catalog.places[zone.key!].resources)
        .map(id => catalog.resources[id][lang]).sort(new Intl.Collator(lang).compare));
    }
  });

  it.each([
    ['Rendez-vous à MÍNLO SPIRE.', 'stanton2b'],
    ['Reach HUR-L1', 'stanton1_l1'],
    ['Fliege nach HUR‑L1!', 'stanton1_l1'],
    ['Travel to HUR-L1 Green Glade Station', 'rr_hur_l1'],
    ['Collect cargo at ArcCorp Mining Area 141', 'stanton2b'],
    ['Travel to microTech Logistics Depot S4LD13', 'stanton4'],
    ['Aberdeen', 'stanton1b'],
    ['Return to microTech', 'stanton4'],
    ['Deliver to Hurston Dynamics on Aberdeen', 'stanton1b'],
    ['Retrieve goods at Brio’s Breaker Yard', 'stanton2b'],
    ['Fly to Pyro IV', 'pyro4'],
    ['Proceed to Levski', 'nyx_levski'],
  ])('recognizes explicit place names in “%s”', (text, key) => {
    const result = questPlaces(text, 'en');
    expect(result.key).toBe(key);
    expect(result.ambiguous).toBe(false);
  });

  it.each([
    '', 'Deliver the Carinite', 'Retrieve Aberdeenite', 'Travel to NotDaymar',
    'Travel to Hurston Dynamics', 'Defend Crusader Security', 'Fly to microTech headquarters',
    'Steal microTech data', 'microTech Logistics', 'Fetch', 'Salvage', 'Go to Party Member',
    'Revive the patient at Hospice', 'Buy goods from ArcCorp', 'Travel to HUR-L10',
    'Respond to Distress Beacon',
  ])('does not infer an objective from generic terms, brands or substrings in “%s”', text => {
    const result = questPlaces(text, 'en');
    expect(result).toMatchObject({ key: null, resources: [], ambiguous: false });
  });

  it.each([
    'Travel from Daymar to Yela', 'Daymar / Aberdeen', 'Go to Lorville or New Babbage',
    'Livrez à Minlo Spire ou à Lorville', 'Travel to Outpost 54', 'Fly to QV Logistics Station',
  ])('preserves ambiguity when several locations match “%s”', text => {
    expect(questPlaces(text, 'en')).toMatchObject({ key: null, ambiguous: true });
  });

  it('only accepts verified catalog IDs when resolving contract data', () => {
    expect(resourceZone('StarMapObject.Stanton1_Lorville', 'en')?.key).toBe('stanton1');
    expect(resourceZone('Daymar', 'en')).toBeNull();
    expect(resourceZone('constructor', 'en')).toBeNull();
  });
});
