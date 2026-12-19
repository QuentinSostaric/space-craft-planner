import { describe, expect, it } from 'vitest';
import { catalog } from './catalog';
import { placeKey, resourceArea } from './starMap';
import { questPlaces } from './questPlaces';

describe('LIVE 13468618', () => {
  for (const [name, id] of [
    ['Lone Ridge', '47a2d72c-46c0-5c73-53a2-4a6d6f4952aa'],
    ["Razor's Edge Storage", '40e5b112-a21b-a301-f431-884a80cbb0ba'],
    ["Gutter’s Survey Site", '42319b6f-3dd4-de41-4c75-ea6efc66e49a'],
    ['Covalex Center R1YW67', '42dc98f6-038f-bdd4-4fd4-d69194e11987'],
  ]) it(name, () => {
    expect(placeKey(id)).toBe(id);
    expect(resourceArea(id)).toBe('nyx1');
    expect(questPlaces('Travel to ' + name, 'en')).toMatchObject({key:'nyx1', ambiguous:false});
    expect(questPlaces('Travel to ' + name, 'en').resources).toHaveLength(19);
    expect(catalog.places[id].directOffers).toEqual([]);
  });
  it('no guess on a generic name', () => expect(questPlaces('Travel to Campsite', 'en').ambiguous).toBe(true));
  for (const id of ['6b897f93-aa6f-4460-b969-35863c62fc35','3a4b1d0e-1679-429a-ad2c-cd9463167018'])
    it(id, () => {
      expect(catalog.contracts[id]).toMatchObject({board:'Career',hiddenInMobiGlas:true});
      expect(catalog.contracts[id].objectivePlace).toBeUndefined();
    });
});

it('separates live pickup and delivery on the same planet and clears previous stops', () => {
  const route = questPlaces("Collect from Gutter’s Survey Site to Covalex Center R1YW67", 'en');
  expect(route.stops.map(s => [s.name, s.role])).toEqual([["Gutter's Survey Site", 'pickup'], ['Covalex Center R1YW67', 'delivery']]);
  expect(questPlaces('Livrez à Covalex Center R1YW67', 'fr').stops.map(s => s.role)).toEqual(['delivery']);
  expect(questPlaces('No destination', 'fr').stops).toEqual([]);
});

it('resolves a transient ID only via a unique generated name, never via a previous target', async () => {
  const { mapTarget } = await import('./starMap');
  const { DEFAULT_MAP } = await import('./preferences');
  const frame = { contract: null, locations: [], build: '13468618', channel: 'live', destination: { id: '990905163017', name: "Razor’s Edge Storage" } };
  expect(mapTarget(frame, { ...DEFAULT_MAP, pinned: null })?.key).toBe('40e5b112-a21b-a301-f431-884a80cbb0ba');
  expect(mapTarget({ ...frame, destination: { id: '990905163017', name: 'Campsite' } }, { ...DEFAULT_MAP, pinned: null })).toBeNull();
  expect(questPlaces("Visit Lone Ridge or Gutter's Survey Site", 'en').ambiguous).toBe(true);
});
