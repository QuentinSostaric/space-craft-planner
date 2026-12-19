import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { catalog } from './catalog';
import { DEFAULT_MAP, DEFAULT_OPTIONS, sanitizeMap } from './preferences';
import { locationDetails, mapTarget, placeKey } from './starMap';
import { QuestOverlay } from './QuestOverlay';
import type { OverlayFrame, OverlayContext, OverlayContract } from './types';

const version = { build: catalog.build.buildNumber, channel: catalog.build.channel };
const map = { ...DEFAULT_MAP, pinned: null };
const context: OverlayContext = { ...version, lang: 'fr' };
const contract: OverlayContract = {
  id: '5e4608e6-cf31-4f36-a82a-9e8540934e0b', title: 'Need Resource for Research', giver: 'Rayari',
  objective: 'Livrer de la carinite sur Daymar', completed: 1, total: 4, remainingSeconds: null,
};
const frame: OverlayFrame = {
  ...version, contract, locations: [{ id: 'Stanton1', name: 'Hurston' }],
  destination: { id: 'Stanton2c', name: 'Yela' }, routeId: 'orison_loc',
};
const card = () => within(screen.getByRole('region', { name: 'Star Map' }));
const mining = () => within(screen.getByRole('region', { name: 'Minage' }));

describe('Star Map data', () => {
  it('uses the pinned location, active SDK target, route and current position in that order', () => {
    expect(mapTarget(frame, { ...map, pinned: 'stanton2b' })).toEqual({ key: 'stanton2b', source: 'pinned' });
    expect(mapTarget(frame, map)).toEqual({ key: 'stanton2c', source: 'destination' });
    const onFoot = { ...frame, destination: null };
    expect(mapTarget(onFoot, map)).toEqual({ key: 'stanton2_orison', source: 'route' });
    expect(mapTarget({ ...onFoot, routeId: 'LOC_RR_S2_L1' }, map)?.key).toBe('rr_cru_l1');
    expect(mapTarget(onFoot, { ...map, mode: 'target', route: false })).toBeNull();
    expect(mapTarget(onFoot, { ...map, mode: 'nearby', route: false })).toEqual({ key: 'stanton1', source: 'nearby' });
    expect(mapTarget(frame, { ...map, mode: 'off', pinned: 'stanton2b' })).toBeNull();
    expect(mapTarget({ ...frame, destination: { id: 'other', name: 'Daymar' } }, { ...map, mode: 'nearby' })).toBeNull();
    expect(mapTarget({ ...onFoot, routeId: 'other' }, map)).toBeNull();
    expect(placeKey('StarMapObject.Stanton2b')).toBe('stanton2b');
    expect(placeKey('{E658B2B1-FAE7-4945-89B8-B332F235D59B}')).toBe('stanton2b');
    expect(placeKey('__proto__')).toBeNull();
    expect(placeKey('constructor')).toBeNull();
  });

  it('groups by giver and deduplicates localized types without reading the title', () => {
    const { givers, missions } = locationDetails('stanton2b', 'fr', true);
    expect(new Set(givers.map(g => g.employer)).size).toBe(givers.length);
    expect(givers.length).toBeLessThan(missions.length);
    expect(givers.find(g => g.employer === 'Eckhart Security')).toEqual({
      employer: 'Eckhart Security', direct: true, area: true, types: ['Mercenariat', 'Primes'],
    });
    const direct = locationDetails('stanton2b', 'en', true, false);
    expect(direct.givers).toHaveLength(2);
    // The title contains “Bounty” but the official category is Mercenary.
    expect(direct.givers[0]).toEqual({ employer: 'Bounty Hunters Guild', direct: true, area: false, types: ['Mercenary'] });
    expect(direct.missions.some(m => m.title.startsWith('Verified Bounty'))).toBe(true);
    expect(locationDetails('stanton2b', 'de', true, false).givers[0].types).toEqual(['Söldner']);
    expect(locationDetails('stanton2_orison', 'fr', true).givers.every(g => g.area && !g.direct)).toBe(true);
    const missing = locationDetails('stantonstar', 'en', false).missions.find(m => m.title === 'Orison Platforms Under Attack');
    expect(missing?.types.size).toBe(0);
  });

  it('collects only matching mission rewards, with variants grouped and no planner filter', () => {
    const data = locationDetails('stanton2b', 'fr', true);
    expect(data.missions[0].direct).toBe(true);
    expect(data.missions.some(m => !m.direct)).toBe(true);
    const pairs = data.missions.map(m => JSON.stringify([m.title, m.employer]));
    expect(new Set(pairs).size).toBe(pairs.length);
    const offered = data.place.offers.flatMap(id => catalog.contracts[id].pools.flatMap(p => catalog.pools[p.id] ?? []));
    expect(new Set(data.blueprints)).toEqual(new Set(offered));
    expect(data.blueprints.length).toBeGreaterThan(10);
    expect(data.resources.map(r => r.name)).toContain('Silicium');
    expect(data.resources.length).toBe(10);
    const local = locationDetails('stanton2b', 'fr', true, false);
    expect(local.missions.every(m => m.direct)).toBe(true);
    expect(local.missions.length).toBeGreaterThan(0);
    expect(local.missions.length).toBeLessThan(data.missions.length);
    expect(local.resources).toEqual(data.resources);
    const rewards = data.place.directOffers.flatMap(id => catalog.contracts[id].pools.flatMap(p => catalog.pools[p.id] ?? []));
    expect(new Set(local.blueprints)).toEqual(new Set(rewards));
  });

  it('does not silently assign a parent region to its child or retain an invalid preference', () => {
    expect(locationDetails('stanton2_orison', 'fr', false)).toMatchObject({ missions: [], resources: [], blueprints: [] });
    expect(locationDetails('stanton2_orison', 'fr', true)).toMatchObject({ place: { name: 'Orison' }, scope: { name: 'Crusader' } });
    expect(sanitizeMap({ lines: -1, missions: false, resources: false, blueprints: false }))
      .toMatchObject({ lines: 3, missions: true });
    expect(sanitizeMap(null)).toEqual(DEFAULT_MAP);
  });
});

describe('Location HUD', () => {
  it('shows only giver, types and scope in the passive list, one row per giver', () => {
    const pin = { ...map, pinned: 'stanton2b', blueprints: false, resources: false, solo: true, regional: false };
    const { rerender } = render(<QuestOverlay frame={frame} context={context} map={pin} />);
    expect(card().getByText('Donneurs de missions')).toBeInTheDocument();
    const rows = card().getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Bounty Hunters Guild · Mercenariat');
    expect(card().getByRole('list')).toHaveStyle({ maxHeight: '60px' });
    expect(card().getAllByText('Local')).toHaveLength(2);
    expect(card().queryByText(/Verified Bounty|PURGE ASD SERVERS/)).toBeNull();
    rerender(<QuestOverlay frame={frame} context={context} map={{ ...pin, regional: true }} />);
    expect(card().getAllByRole('listitem')[1]).toHaveTextContent('Eckhart Security · Mercenariat / Primes');
    expect(card().getAllByText('Local + zone')).toHaveLength(2);
  });

  it('keeps only the quest area in the contract, independently of Star Map targets', () => {
    const { rerender } = render(<QuestOverlay frame={frame} context={context} map={map} />);
    expect(mining().queryByText('Hurston')).toBeNull();
    expect(mining().getByText('Daymar').parentElement).toHaveTextContent('Silicium');
    expect(mining().queryByText('Yela')).toBeNull();
    expect(card().getByText('Yela')).toBeInTheDocument();
    expect(card().getByText('Cible quantique')).toBeInTheDocument();
    rerender(<QuestOverlay frame={{ ...frame, destination: null, routeId: null,
      contract: { ...contract, objective: 'Go to Hurston' } }} context={context} map={map} />);
    expect(mining().getByText('Hurston')).toBeInTheDocument();
    expect(mining().queryByText(/Ici/)).toBeNull();
    expect(card().getByText('Ici')).toBeInTheDocument();
    rerender(<QuestOverlay frame={{ ...frame, contract: { ...contract, objective: 'Daymar or Hurston' } }}
      context={context} map={map} />);
    expect(mining().getByText('Plusieurs lieux possibles')).toBeInTheDocument();
    rerender(<QuestOverlay frame={{ ...frame, contract: null }} context={context} map={map} />);
    expect(screen.queryByRole('region', { name: 'Minage' })).toBeNull();
    expect(card().getByText('Yela')).toBeInTheDocument();
    rerender(<QuestOverlay frame={{ ...frame, build: null }} context={context} map={map} />);
    expect(screen.queryByRole('region', { name: 'Minage' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Star Map' })).toBeNull();
  });

  it('uses only a verified fixed contract area when the objective lacks a place', () => {
    const fixed = { ...contract, id: '78d22fbc-9a43-488e-92c3-9ab4da455579', objective: 'Deliver the shipment' };
    const { rerender } = render(<QuestOverlay frame={{ ...frame, contract: fixed }} context={context} />);
    expect(mining().getByText('Zone du contrat')).toBeInTheDocument();
    expect(mining().getByText('CRU L1').parentElement).toHaveTextContent('Bexalite');
    rerender(<QuestOverlay frame={{ ...frame, contract: { ...fixed, objective: 'Travel to Daymar' } }} context={context} />);
    expect(mining().getByText('Daymar')).toBeInTheDocument();
    rerender(<QuestOverlay frame={{ ...frame, contract: { ...fixed, objective: 'Daymar or Yela' } }} context={context} />);
    expect(mining().getByText('Plusieurs lieux possibles')).toBeInTheDocument();
    expect(mining().queryByText('CRU L1')).toBeNull();
    rerender(<QuestOverlay frame={{ ...frame, contract: { ...fixed, id: 'unverified' } }} context={context} />);
    expect(mining().getByText('Lieu non identifié')).toBeInTheDocument();
  });

  it('keeps the active contract separate from area-only data and responds to toggles and changing places', () => {
    const route = { ...frame, destination: null };
    const { rerender } = render(<QuestOverlay frame={route} context={context} map={map} />);
    expect(card().getByText('Orison')).toBeInTheDocument();
    expect(card().getByText(/Données de la zone uniquement · Crusader/)).toBeInTheDocument();
    expect(card().getByText('Itinéraire')).toBeInTheDocument();
    rerender(<QuestOverlay frame={route} context={context} map={{ ...map, area: false, solo: true }} />);
    expect(card().getByText('Aucune donnée répertoriée')).toBeInTheDocument();
    expect(screen.queryByText(contract.title)).toBeNull();
    rerender(<QuestOverlay frame={route} context={context} map={{ ...map, mode: 'off', solo: true }}
      options={{ ...DEFAULT_OPTIONS, questResources: false }} />);
    expect(screen.queryByRole('region', { name: 'Minage' })).toBeNull();
    expect(screen.getByText(contract.title)).toBeInTheDocument();
  });

  it('filters givers by type, plans and minerals independently and clears them for a new target', () => {
    const pin = { ...map, pinned: 'stanton2b', lines: 2, solo: true };
    const { rerender } = render(<QuestOverlay interactive frame={frame} context={context} map={pin} />);
    const [givers, blueprints, minerals] = card().getAllByRole('list');
    expect(givers).toHaveStyle({ maxHeight: '40px' });
    expect(blueprints.children.length).toBeGreaterThan(10);
    expect(minerals.children).toHaveLength(10);
    const search = (name: RegExp, value: string) => fireEvent.change(card().getByRole('searchbox', { name }), { target: { value } });
    search(/Donneurs/, 'eckhart primes');
    expect(givers.children).toHaveLength(1);
    expect(givers).toHaveTextContent('Eckhart Security');
    search(/Plans de missions/, 'impossible___blueprint');
    expect(blueprints).toHaveTextContent('Aucun résultat');
    search(/Ressources à miner/, 'a pied');
    expect(minerals).toHaveTextContent('À pied');
    expect(minerals).not.toHaveTextContent('Vaisseau');
    expect(givers).toHaveTextContent('Eckhart Security');
    rerender(<QuestOverlay interactive frame={frame} context={context}
      map={{ ...pin, pinned: 'stanton2_l1', missions: false, blueprints: false }} />);
    expect(card().getByRole('searchbox')).toHaveValue('');
    expect(card().getAllByRole('listitem')).toHaveLength(5);
  });
});
