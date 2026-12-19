// From a complete, already extracted LIVE build:
// node scripts/buildOverlayIndex.mjs ../sc-craft-exporter [--check]
// Only derived display data is bundled. No XML, file paths, URLs or player data.
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, resolve, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { buildPlaces } from './buildOverlayPlaces.mjs';
import { matchesMissionReference, MISSION_REFERENCE_BUILD } from '../client/src/data/missionReference.ts';
import { isReleased, minimumOn, successGain } from '../client/src/utils/reputationModel.ts';

const client = fileURLToPath(new URL('../client/', import.meta.url));
const { JSDOM } = createRequire(resolve(client, 'package.json'))('jsdom');
const { DOMParser } = new JSDOM('').window;
const parser = new DOMParser();
const [exporter, option] = process.argv.slice(2);
if (!exporter || (option && option !== '--check')) {
  throw new Error('Usage: node scripts/buildOverlayIndex.mjs <exporter> [--check]');
}
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
async function snapshot(kind) {
  const data = await readJson(resolve(client, 'public/data', `mission-${kind}-${MISSION_REFERENCE_BUILD}.json`));
  assert.ok(data.schemaVersion === 1 && matchesMissionReference(data.build), 'Mission snapshot build mismatch');
  return data;
}
const intelligence = await snapshot('intelligence');
const operations = await snapshot('operations');
const { build } = intelligence;
const load = name => readJson(resolve(exporter, 'output', `${build.label}-${name}.json`));
const core = await load('client-chunks/core');
const sources = await load('client-chunks/resourceData');
const rewards = await load('mission-rewards');
const refs = await load('blueprint-ref-index');
assert.equal(refs.meta.label, build.label);
assert.equal(sources.materialSources.metadata.label, build.label);
assert.ok(matchesMissionReference({ ...core, label: rewards.meta.label }), 'Exporter build mismatch');
assert.equal(core.datasetId, sources.datasetId, 'Resource data build mismatch');
assert.equal(core.blueprints.length, core.blueprintCount);
assert.equal(rewards.blueprintRewardContracts.length, rewards.summary.blueprintRewardContractCount);

const records = resolve(exporter, 'work', build.label, 'Data/libs/foundry/records');
async function xml(relative) {
  const path = resolve(records, relative);
  assert.ok(path.startsWith(records + sep) && path.endsWith('.xml'));
  // An unrelated expanded FTL board alone exceeds 4 GiB. Never load a full directory.
  assert.ok((await stat(path)).size < 16 * 1024 ** 2, `Oversize record ${relative}`);
  const root = parser.parseFromString(await readFile(path, 'utf8'), 'text/xml').documentElement;
  assert.notEqual(root.tagName, 'parsererror', `Malformed XML ${relative}`);
  return root;
}

const contracts = Object.create(null);
const tracks = Object.create(null);
const pools = Object.create(null);
const guides = Object.create(null);
const resources = Object.create(null);
const bySource = new Map();
const sourceKey = (file, name) => JSON.stringify([file, name]);
const trackById = new Map(intelligence.tracks.map(track => [track.id, track]));
const allIds = new Set();

// Follow the contract template's display type GUID to the game's MissionType
// record. Never derive a category from a title, an employer or a file name.
const typeByGuid = new Map();
for (const file of await readdir(resolve(records, 'missiontype'), { recursive: true })) {
  if (!file.endsWith('.xml')) continue;
  const root = await xml('missiontype/' + file);
  const guid = root.getAttribute('__ref');
  if (root.getAttribute('__type') !== 'MissionType' || !guid || !root.tagName.startsWith('MissionType.')) continue;
  assert.ok(!typeByGuid.has(guid), 'Duplicate mission type');
  typeByGuid.set(guid, root.tagName.slice('MissionType.'.length));
}
const typeByTemplate = new Map();
async function missionType(file) {
  if (!file) return undefined;
  if (!typeByTemplate.has(file)) {
    const template = await xml(file);
    const info = template.querySelectorAll('contractDisplayInfo > ContractDisplayInfo');
    const type = info.length === 1 ? typeByGuid.get(info[0].getAttribute('type')) : undefined;
    typeByTemplate.set(file, type);
  }
  return typeByTemplate.get(file);
}

for (const mission of intelligence.missions) {
  const { id, title, employer } = mission;
  assert.ok(id && !allIds.has(id), 'Missing or duplicate contract GUID');
  allIds.add(id);
  // Resolve before filtering so that an excluded twin cannot leak its rewards to a released contract.
  const key = sourceKey(mission.sourceFile, mission.debugName);
  if (!bySource.has(key)) bySource.set(key, []);
  bySource.get(key).push(id);
  if (!isReleased(mission) || mission.plannerBlockers.includes('hidden-contract')) continue;

  const reputation = [];
  const trackIds = new Set([...mission.reputationRewards, ...mission.requirements].map(item => item.trackId));
  for (const trackId of trackIds) {
    const track = trackById.get(trackId);
    if (!track || /placeholder/i.test(track.factionName)) continue;
    const gain = successGain(mission, trackId);
    const unresolved = mission.requirements.some(r => r.trackId === trackId && !r.exclude && r.minStandingResolved === false);
    const min = unresolved ? null : minimumOn(mission, trackId);
    if (gain === null && min === null) continue;
    tracks[trackId] = { faction: track.factionName, scope: track.scopeName, ceiling: track.reputationCeiling };
    reputation.push({ trackId, gain, min });
  }
  contracts[id] = {
    title,
    missionType: await missionType(mission.templateFile),
    employer: !employer || /~mission\(|^Unknown$|^@/i.test(employer) ? null : employer,
    reputation, pools: [], guide: null,
  };
}

for (const op of operations.operations) {
  for (const { id } of op.contracts) {
    const contract = contracts[id];
    if (!contract) continue;
    assert.equal(contract.guide, null, `Conflicting guide for ${id}`);
    guides[op.id] = op.title;
    contract.guide = op.id;
  }
}

// Five pairs of blueprint reward contracts have the same file and debug name on 13468618.
// Consult only the ambiguous XML records and require a unique match under the exact handler.
const handlers = new Map();
async function rewardId({ contractFile, contractDebugName, handlerDebugName }) {
  const ids = bySource.get(sourceKey(contractFile, contractDebugName));
  assert.ok(ids?.length, `Unknown reward contract ${contractDebugName}`);
  if (ids.length === 1) return ids[0];
  if (!handlers.has(contractFile)) {
    const root = await xml(contractFile);
    const rows = [...root.querySelectorAll('generators > * > contracts > *')].map(node => ({
      handler: node.parentElement.parentElement.getAttribute('debugName'),
      name: node.getAttribute('debugName'), id: node.getAttribute('id'),
    }));
    handlers.set(contractFile, rows);
  }
  const matches = handlers.get(contractFile).filter(row =>
    row.handler === handlerDebugName && row.name === contractDebugName && ids.includes(row.id));
  assert.equal(matches.length, 1, `Ambiguous reward contract ${contractDebugName}`);
  return matches[0].id;
}

// Two legitimate crafting records on 13468618 lack the exporter's bp_craft* prefix.
// Only include a display name when the reward GUID, blueprint, output entity GUID and
// localization token all resolve. This does not add recipes to the crafting catalog.
async function extraRewardNames() {
  const directory = 'crafting/blueprints/crafting';
  const files = await readdir(resolve(records, directory), { recursive: true });
  const extras = files.filter(file => file.endsWith('.xml') && !/^bp_craft/i.test(basename(file)));
  const names = new Map();
  if (!extras.length) return names;
  const items = await readdir(resolve(records, 'entities/scitem'), { recursive: true });
  const tokens = new Map();
  for (const file of extras) {
    const root = await xml(directory + '/' + file);
    const guid = root.getAttribute('__ref');
    const entityId = root.querySelector('processSpecificData > CraftingProcess_Creation')?.getAttribute('entityClass');
    if (!guid || !entityId) continue;
    // The basename only narrows down which XML files to read.
    const candidate = basename(file).replace(/^bp_/i, '').toLowerCase();
    for (const item of items.filter(path => basename(path).toLowerCase() === candidate)) {
      const entity = await xml('entities/scitem/' + item);
      if (entity.getAttribute('__ref') !== entityId) continue;
      const key = entity.querySelector('SCItemPurchasableParams')?.getAttribute('displayName');
      if (key?.startsWith('@item_Name')) tokens.set(key.slice(1), guid);
    }
  }
  const ini = await readFile(resolve(records, '../../../Localization/english/global.ini'), 'utf8');
  for (const line of ini.split(/\r?\n/)) {
    const [, token, text] = line.match(/^(item_Name[^,=]*)(?:,[^=]*)?=(.+)$/) ?? [];
    if (tokens.has(token)) names.set(tokens.get(token), text.trim());
  }
  return names;
}

const extraNames = await extraRewardNames();
const blueprintNames = new Map(core.blueprints.map(bp => [bp.id, bp.name]));
// The reward export may supply only a pool GUID, especially for Wikelo and Vanduul.
// Resolve pool contents against the verified blueprint GUID index, never a file name.
const poolDirectory = 'crafting/blueprintrewards';
const poolNames = new Map();
for (const file of await readdir(resolve(records, poolDirectory), { recursive: true })) {
  if (!file.endsWith('.xml')) continue;
  const root = await xml(poolDirectory + '/' + file);
  const guid = root.getAttribute('__ref');
  if (root.getAttribute('__type') !== 'BlueprintPoolRecord' || !guid) continue;
  assert.ok(!poolNames.has(guid), `Duplicate pool ${guid}`);
  const names = new Set();
  for (const reward of root.querySelectorAll('blueprintRewards > BlueprintReward')) {
    if (!(Number(reward.getAttribute('weight')) > 0)) continue;
    const blueprintId = reward.getAttribute('blueprintRecord');
    const ref = refs.references[blueprintId];
    const name = blueprintNames.get(ref?.label?.toLowerCase()) ?? extraNames.get(blueprintId);
    if (name) names.add(name);
  }
  poolNames.set(guid, [...names]);
}
const rewarded = new Set();
let missingPools = 0;
for (const row of rewards.blueprintRewardContracts) {
  const id = await rewardId(row);
  assert.ok(!rewarded.has(id), `Duplicate reward definition for ${id}`);
  rewarded.add(id);
  const contract = contracts[id];
  if (!contract) continue;
  for (const { pool, chance } of row.blueprintRewards) {
    const names = poolNames.get(pool?.guid);
    if (!names?.length) {
      missingPools++;
      continue;
    }
    assert.ok(pool.guid && (chance === null || (Number.isFinite(chance) && chance >= 0 && chance <= 1)));
    if (chance === 0) continue;
    pools[pool.guid] = names;
    contract.pools.push({ id: pool.guid, chance });
  }
}

// Keep game-specific mineral names intact. Canonical IDs are the planner's IDs.
const translations = {
  beryl: ['Béryl', 'Beryll'], copper: ['Cuivre', 'Kupfer'], corundum: ['Corindon', 'Korund'],
  gold: ['Or', 'Gold'], ice: ['Glace', 'Eis'], iron: ['Fer', 'Eisen'], quartz: ['Quartz', 'Quarz'],
  silicon: ['Silicium', 'Silizium'], tin: ['Étain', 'Zinn'], titanium: ['Titane', 'Titan'],
  tungsten: ['Tungstène', 'Wolfram'], 'carinite-pure': ['Carinite pure', 'Reines Carinite'],
  'degnous-root': ['Racine de Degnous', 'Degnous-Wurzel'], 'saldynium-ore': ['Minerai de Saldynium', 'Saldynium-Erz'],
  'recycled-material-composite': ['Composite de matériaux recyclés', 'Recycling-Verbundmaterial'],
  'valakkar-fang-apex': ['Croc de Valakkar (Apex)', 'Valakkar-Fangzahn (Apex)'],
  'yormandi-eye': ['Œil de Yormandi', 'Yormandi-Auge'],
};
for (const { id, name } of core.resources) {
  const [fr, de] = translations[id] ?? [name, name];
  resources[id] = { en: name, fr, de };
}
const { places, placeIds } = await buildPlaces({
  records, xml, missions: intelligence.missions, contracts, materials: sources.materialSources, resources,
});

const output = resolve(client, 'src/overlay/catalog.json');
const catalog = { build, contracts, tracks, pools, guides, places, placeIds, resources };
const { mergeWorld } = await import(pathToFileURL(resolve(exporter, 'lib/worldOverlay.mjs')).href);
const directory = await mergeWorld(catalog, resolve(exporter, 'output', build.label + '-world-final'), intelligence);
const routesPath = resolve(client, 'src/data/missionRoutes.json');
const routes = JSON.stringify(directory) + '\n';
if (option === '--check') assert.equal((await readFile(routesPath, 'utf8')) === routes, true, 'Stale mission routes');
else await writeFile(routesPath, routes);
const data = JSON.stringify(catalog) + '\n';
if (option === '--check') {
  assert.ok(await readFile(output, 'utf8') === data, 'The offline overlay catalog needs to be regenerated.');
} else {
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, data);
}
console.log(`${build.label}: ${Object.keys(contracts).length} contracts, ${Object.keys(places).length} places, ${missingPools} unresolved pool references omitted.`);
