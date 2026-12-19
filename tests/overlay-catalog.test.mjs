import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { matchesMissionReference, MISSION_REFERENCE_BUILD } from '../client/src/data/missionReference.ts';
import { isReleased, successGain } from '../client/src/utils/reputationModel.ts';

const raw = await readFile(new URL('../client/src/overlay/catalog.json', import.meta.url), 'utf8');
const catalog = JSON.parse(raw);
async function snapshot(kind) {
  const file = new URL(`../client/public/data/mission-${kind}-${MISSION_REFERENCE_BUILD}.json`, import.meta.url);
  return JSON.parse(await readFile(file, 'utf8'));
}

test('the offline overlay only includes released mobiGlas and physical board contracts for the selected LIVE reference', async () => {
  const intelligence = await snapshot('intelligence');
  assert.ok(matchesMissionReference(catalog.build));
  assert.deepEqual(catalog.build, intelligence.build);
  assert.doesNotMatch(raw, /https?:|\.xml\b|data:image|__proto__/i);
  const directory = JSON.parse(await readFile(new URL('../client/src/data/missionRoutes.json', import.meta.url), 'utf8'));
  assert.deepEqual(directory.build, catalog.build);
  assert.deepEqual(new Set(Object.keys(directory.routes)), new Set(Object.keys(catalog.contracts)));
  const included = intelligence.missions.filter(mission => isReleased(mission)
    && (!mission.plannerBlockers.includes('hidden-contract') || ['Career', 'Notice'].includes(directory.routes[mission.id]?.board)));
  const hidden = included.filter(m => m.plannerBlockers.includes('hidden-contract'));
  assert.equal(hidden.filter(m => directory.routes[m.id].board === 'Career').length, 242);
  assert.equal(hidden.filter(m => directory.routes[m.id].board === 'Notice').length, 29);
  for (const { id } of hidden) {
    assert.equal(catalog.contracts[id].board, directory.routes[id].board);
    assert.equal(catalog.contracts[id].hiddenInMobiGlas, true);
    assert.ok(directory.routes[id].variants.every(v => v.stops.length));
  }
  assert.equal(Object.keys(catalog.contracts).length, included.length);
  for (const mission of included) {
    const contract = catalog.contracts[mission.id];
    assert.equal(contract.title, mission.title);
    if (!mission.templateFile) assert.equal(contract.missionType, undefined);
    else assert.match(contract.missionType, /^[a-zA-Z_]+$/);
    for (const { trackId, gain, min } of contract.reputation) {
      assert.ok(catalog.tracks[trackId]);
      assert.equal(gain, successGain(mission, trackId));
      if (min !== null) {
        assert.ok(mission.requirements.some(r => r.trackId === trackId && !r.exclude && r.minReputation === min));
        assert.ok(!mission.requirements.some(r => r.trackId === trackId && !r.exclude && r.minStandingResolved === false));
      }
    }
    for (const { id, chance } of contract.pools) {
      const names = catalog.pools[id];
      assert.ok(names.length && names.every(name => name.trim() && !name.startsWith('BP_')));
      assert.ok(chance === null || (Number.isFinite(chance) && chance > 0 && chance <= 1));
    }
  }
});

test('template categories come from the game display record, not from contract text', () => {
  const local = catalog.places.stanton2b.directOffers.map(id => catalog.contracts[id]);
  const bounty = local.find(contract => contract.title.startsWith('Verified Bounty'));
  assert.equal(bounty.missionType, 'Mercenary');
  assert.equal(catalog.contracts['593a375f-1344-4eea-a8cb-caf3acbd9fb5'].missionType, undefined);
});

test('same-title variants have separate projected gains and a shared pool probability', () => {
  const first = catalog.contracts['cb582593-5230-4146-9e15-6e04e8cdcdac'];
  const second = catalog.contracts['5e4608e6-cf31-4f36-a82a-9e8540934e0b'];
  assert.equal(first.title, second.title);
  assert.equal(first.employer, second.employer);
  assert.deepEqual([first, second].map(c => [c.reputation[0].gain, c.reputation[0].min]), [[100, 350], [150, 750]]);
  assert.deepEqual(first.pools, second.pools);
  assert.equal(first.pools[0].chance, 0.25);
  assert.equal(catalog.pools[first.pools[0].id].length, 9);
  assert.equal(first.guide, 'hathor');
});

test('different XML handlers with identical contract names do not expose excluded twins', () => {
  assert.equal(catalog.contracts['90da5507-58fa-45a6-8388-f2bb84d4b814'], undefined);
  const released = catalog.contracts['c6e070d0-ac7b-4f80-a941-772fb0de9981'];
  assert.equal(released.pools[0].id, '819a9851-9c2e-4a24-872b-b860331d32d0');
  // Vanduul rewards have no inline blueprint names in the mission reward export.
  const intersec = catalog.contracts['4c391efe-5591-404b-8da9-45a32c6e483a'];
  assert.deepEqual(intersec.pools.map(pool => catalog.pools[pool.id]), [
    ['Skarnov "Raider Camo" Rifle'], ['Skarnov Rifle Battery (30 cap)'],
  ]);
});

test('atypically named blueprint records still contribute verified item names, without empty entries', () => {
  assert.deepEqual(catalog.pools['2d41e70b-7121-4012-bcd8-03ceb28fe74e'], ['Monolith Helmet Shadowflux']);
  assert.ok(catalog.pools['4b340951-c7f6-49af-bcc7-9fadcecf6c8c'].includes('Dominance-2 Scattergun'));
  assert.equal(catalog.pools['a79a915d-5186-4f87-8140-69bca9fc335e'].length, 15);
});

test('all released guide assignments and named rewards refer to the same lookup keys', async () => {
  const { operations } = await snapshot('operations');
  for (const guide of operations) {
    for (const contract of guide.contracts) {
      const record = catalog.contracts[contract.id];
      assert.equal(record.guide, guide.id);
      assert.equal(catalog.guides[record.guide], guide.title);
      for (const pool of contract.blueprintRewards) {
        const names = pool.blueprints.map(bp => bp.name).filter(Boolean);
        if (!names.length) continue;
        assert.ok(record.pools.some(p => p.id === pool.poolId && p.chance === pool.chance));
        assert.deepEqual(new Set(catalog.pools[pool.poolId]), new Set(names));
      }
    }
  }
});

test('StarMap lookups cover the Daymar example, material aliases and all desktop languages', () => {
  assert.equal(catalog.places.stanton2b.name, 'Daymar');
  const here = catalog.places.stanton2b.resources;
  assert.deepEqual(here.agricium, ['ship-mining']);
  assert.deepEqual(here.dolivine, ['hand-mining']);
  assert.deepEqual(here.hadanite, ['hand-mining']);
  assert.deepEqual(catalog.places.stanton1.resources.aluminium, ['ship-mining']);
  assert.equal(catalog.resources.copper.fr, 'Cuivre');
  assert.equal(catalog.resources.copper.de, 'Kupfer');
  for (const place of Object.values(catalog.places)) {
    assert.equal(place.resources.aluminum, undefined);
    for (const [id, methods] of Object.entries(place.resources)) {
      for (const lang of ['en', 'fr', 'de']) assert.ok(catalog.resources[id][lang].trim());
      assert.ok(methods.length && methods.every(method => ['ship-mining', 'hand-mining', 'vehicle-mining'].includes(method)));
    }
  }
});

test('StarMap GUIDs and parent records resolve without copying regional data to a POI', () => {
  const { places, placeIds } = catalog;
  assert.equal(placeIds['e658b2b1-fae7-4945-89b8-b332f235d59b'], 'stanton2b');
  assert.equal(places.stanton2b.parent, 'stanton2');
  const spire = places.fob_abandoned_stanton2b_fob1;
  assert.equal(spire.name, 'Minlo Spire');
  assert.equal(spire.parent, 'stanton2b');
  assert.deepEqual(spire.resources, {});
  assert.deepEqual(spire.offers, []);
  assert.equal(places.stanton2_l1.name, 'CRU L1');
  assert.deepEqual(places.stanton2_l1.resources.titanium, ['ship-mining']);
  assert.deepEqual(places.rr_cru_l1.resources, {});
  assert.equal(new Set(Object.values(placeIds)).size, Object.keys(places).length);
  for (const [id, key] of Object.entries(placeIds)) {
    assert.match(id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    const place = places[key];
    assert.ok(place.name.trim() && !place.name.startsWith('<='));
    const seen = new Set([key]);
    for (let parent = place.parent; parent; parent = places[parent].parent) {
      assert.ok(places[parent] && !seen.has(parent));
      seen.add(parent);
    }
    const ids = new Set(place.offers);
    assert.equal(ids.size, place.offers.length);
    assert.ok(place.offers.every(offer => Object.hasOwn(catalog.contracts, offer)));
    assert.ok(place.directOffers.every(offer => ids.has(offer)));
  }
});

test('direct locations, explicit locality members and sub-contract variants stay distinct', () => {
  const { places, contracts, pools } = catalog;
  const daymar = places.stanton2b;
  const direct = '4cfe6e6b-9528-43eb-ab7a-1c1e14942173';
  const grouped = 'a5306c38-5aaf-4a81-92e5-9f22f567092c';
  assert.ok(daymar.directOffers.includes(direct));
  assert.ok(!places.stanton2.offers.includes(direct));
  assert.ok(daymar.offers.includes(grouped) && !daymar.directOffers.includes(grouped));
  assert.ok(!places.stanton1.offers.includes(grouped));
  const names = contracts[grouped].pools.flatMap(({ id }) => pools[id]);
  assert.ok(names.includes('Arbor MHV Mining Laser'));

  // The handler requires Stanton. A variant specifically covers the Crusader group.
  const variant = '5c0092ae-d9b1-4425-a40b-a4d70c7b6968';
  assert.ok(daymar.offers.includes(variant) && !places.stantonstar.offers.includes(variant));
  // Neither contradictory conditions (Nyx AND Stanton) nor runtime properties are evidence.
  const indexed = new Set(Object.values(places).flatMap(place => place.offers));
  assert.ok(!indexed.has('d5208166-7993-44ff-825c-59309a6a88ec'));
  assert.ok(!indexed.has('c0100009-7325-4ba0-873a-f62fd1cb894d'));
});

test('an objective needs a single verified mission or delivery area independent of offer eligibility', () => {
  const { contracts, places } = catalog;
  const delivery = contracts['78d22fbc-9a43-488e-92c3-9ab4da455579'];
  assert.equal(delivery.objectivePlace, 'stanton2_l1');
  assert.deepEqual(places[delivery.objectivePlace].resources.bexalite, ['ship-mining']);
  assert.equal(contracts['ada151a3-41e3-4050-8bd4-3a2741cd87c2'].objectivePlace, 'pyro1');
  assert.equal(contracts['f8d9090e-07e6-412d-bb9e-349fa3d4b42d'].objectivePlace, 'pyro3');
  for (const id of [
    '4cfe6e6b-9528-43eb-ab7a-1c1e14942173', // Different moons depending on the selected sub-contract.
    'd2d5d5df-eeca-47ee-85c4-c600021c2512', // Pickup area only.
    'ae40e703-be30-4fbb-80df-9de4e5447b61', // Multiple drop-off areas.
    '67ef3627-a947-4628-b983-7ad1772919e5', // Several alternative locations in one property.
    '4c708016-1414-5fb7-5a6d-c15ef62d07a3', // A planetary tag also matches caves on its moons.
  ]) assert.equal(contracts[id].objectivePlace, undefined, id);
  for (const { objectivePlace } of Object.values(contracts)) {
    if (objectivePlace) assert.ok(Object.keys(places[objectivePlace].resources).length);
  }
});
